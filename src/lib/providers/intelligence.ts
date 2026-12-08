/**
 * 情报汇总：并发调用各数据源（各自独立超时），合并为 IntelligenceResult。
 * 不同数据库可能共享上游数据——这里只做合并展示，不把它们当作完全独立的多重证据。
 */
import { parseIp, type ParsedIp } from '../ip-validation';
import { SCORING_VERSION } from '../scoring/reputation';
import type { GeoObservation, IntelligenceResult, IpTypeJudgement, IpTypeValue, ProviderRun, ReputationSignals } from '../types';
import type { Env } from './env';
import { abuseipdb, cloudflareFromCf, dnsbl, ipinfo, maxmind, mkRun, rdap, tor, type CloudflareCf } from './sources';

/** AbuseIPDB usageType → 本站 IP 类型 */
export function mapUsageType(u: string | null): IpTypeValue | null {
  if (!u) return null;
  const s = u.toLowerCase();
  if (s.includes('mobile')) return 'mobile';
  if (s.includes('fixed line')) return 'residential';
  if (s.includes('data center') || s.includes('hosting') || s.includes('content delivery')) return 'hosting';
  if (s.includes('university') || s.includes('school') || s.includes('library')) return 'education';
  if (s.includes('commercial') || s.includes('organization') || s.includes('government') || s.includes('military')) return 'business';
  return null;
}

/** IPinfo asn.type / MaxMind user_type → 本站 IP 类型 */
export function mapAsnType(t: string | null): IpTypeValue | null {
  if (!t) return null;
  const s = t.toLowerCase();
  if (s === 'isp' || s === 'residential') return 'residential';
  if (s === 'cellular') return 'mobile';
  if (s === 'hosting') return 'hosting';
  if (s === 'business' || s === 'government' || s === 'cafe' || s === 'library') return 'business';
  if (s === 'education' || s === 'college' || s === 'school') return 'education';
  return null;
}

export interface GatherContext {
  mode: 'self' | 'manual';
  cf?: CloudflareCf;
}

export async function gatherIntelligence(ip: ParsedIp, env: Env, ctx: GatherContext): Promise<IntelligenceResult> {
  const [cfOut, ipinfoOut, mmOut, abuseOut, rdapOut, torOut, blOut] = await Promise.all([
    ctx.mode === 'self'
      ? Promise.resolve(cloudflareFromCf(ctx.cf))
      : Promise.resolve({ run: mkRun('cloudflare', 'skipped', '手动查询模式：边缘信息描述的是访问者本人连接，不用于被查询地址'), data: null }),
    ipinfo(ip, env),
    maxmind(ip, env),
    abuseipdb(ip, env),
    rdap(ip, env, parseIp),
    tor(ip, env),
    dnsbl(ip, env),
  ]);

  const providers: ProviderRun[] = [cfOut.run, ipinfoOut.run, mmOut.run, abuseOut.run, rdapOut.run, torOut.run, blOut.run];

  // ASN：优先 Cloudflare（实际连接），其次 IPinfo、MaxMind
  const asnCandidates = [
    cfOut.data && { number: cfOut.data.asn, org: cfOut.data.org, source: 'cloudflare' as const },
    ipinfoOut.data && { number: ipinfoOut.data.asn, org: ipinfoOut.data.org, source: 'ipinfo' as const },
    mmOut.data && { number: mmOut.data.asn, org: mmOut.data.org, source: 'maxmind' as const },
  ].filter((x): x is NonNullable<typeof x> => !!x && x.number !== null);
  const asn = asnCandidates[0] ?? { number: null, org: null, source: null };

  const geo: GeoObservation[] = [];
  if (cfOut.data) geo.push(cfOut.data.geo);
  if (ipinfoOut.data) geo.push(ipinfoOut.data.geo);
  if (mmOut.data) geo.push(mmOut.data.geo);
  if (abuseOut.data?.country) geo.push({ source: 'abuseipdb', country: abuseOut.data.country, region: null, city: null });

  // IP 类型：列出每个判断依据，冲突时如实展示
  const basis: string[] = [];
  const votes: IpTypeValue[] = [];
  const priv = ipinfoOut.data?.privacy;
  const fromIpinfo = mapAsnType(ipinfoOut.data?.asnType ?? null);
  if (fromIpinfo) { votes.push(fromIpinfo); basis.push(`IPinfo ASN 类型：${ipinfoOut.data!.asnType}`); }
  const fromMm = mapAsnType(mmOut.data?.userType ?? null);
  if (fromMm) { votes.push(fromMm); basis.push(`MaxMind user_type：${mmOut.data!.userType}`); }
  const fromAbuse = mapUsageType(abuseOut.data?.usageType ?? null);
  if (fromAbuse) { votes.push(fromAbuse); basis.push(`AbuseIPDB 使用类型：${abuseOut.data!.usageType}`); }
  if (priv?.hosting === true && !votes.includes('hosting')) { votes.push('hosting'); basis.push('IPinfo 隐私检测：hosting = true'); }
  const distinct = [...new Set(votes)];
  if (distinct.length > 1) basis.push(`数据源判断不一致：${distinct.join(' / ')}，以第一来源为准并保留差异`);
  const ipType: IpTypeJudgement = { value: votes[0] ?? 'unknown', basis: basis.length ? basis : ['已启用的数据源未提供网络类型分类'] };

  // 规范化风险信号
  const torSignals = [torOut.data, priv?.tor ?? null, abuseOut.data?.isTor ?? null].filter((v): v is boolean => v !== null);
  let hosting: boolean | null = null;
  if (priv?.hosting !== null && priv?.hosting !== undefined) hosting = priv.hosting;
  else if (fromAbuse || fromIpinfo || fromMm) hosting = (fromIpinfo ?? fromMm ?? fromAbuse) === 'hosting';

  const signals: ReputationSignals = {
    abuse: abuseOut.data
      ? { confidence: abuseOut.data.confidence, totalReports: abuseOut.data.totalReports, distinctUsers: abuseOut.data.distinctUsers, lastReportedAt: abuseOut.data.lastReportedAt }
      : null,
    anonymity: {
      tor: torSignals.length ? torSignals.some(Boolean) : null,
      vpn: priv?.vpn ?? null,
      proxy: priv?.proxy ?? null,
      relay: priv?.relay ?? null,
    },
    hosting,
    blacklist: blOut.data ? { checked: blOut.data.checked, listed: blOut.data.listed } : null,
  };

  return {
    subject: { ip: ip.normalized, family: ip.family, mode: ctx.mode },
    observedAt: new Date().toISOString(),
    scoringVersion: env.SCORING_VERSION ?? SCORING_VERSION,
    providers,
    asn,
    geo,
    rdap: rdapOut.data,
    ipType,
    usageTypeRaw: abuseOut.data?.usageType ?? null,
    signals,
  };
}
