/**
 * 数据源适配器（Provider Adapters）。
 * 每个适配器只负责：调用官方接口 → 规范化为本站结构。未配置密钥时返回 not_configured，绝不伪造结果。
 */
import type { ParsedIp } from '../ip-validation';
import { reverseForDnsbl } from '../ip-validation';
import type { GeoObservation, ProviderId, ProviderRun, ProviderState, RdapSummary } from '../types';
import { enabled, type Env } from './env';
import { FetchError, isAllowedUrl, safeFetch, safeJson } from './http';

/** 第三方返回的不可信 JSON：每个字段在使用前都经过 str()/bool()/typeof 校验 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type LooseJson = any;

export interface AdapterOutput<T> {
  run: ProviderRun;
  data: T | null;
}

export const PROVIDER_META: Record<ProviderId, { name: string; thirdParty: boolean; docs: string }> = {
  cloudflare: { name: 'Cloudflare 边缘连接信息', thirdParty: false, docs: 'https://developers.cloudflare.com/workers/runtime-apis/request/#incomingrequestcfproperties' },
  ipinfo: { name: 'IPinfo', thirdParty: true, docs: 'https://ipinfo.io/developers' },
  maxmind: { name: 'MaxMind GeoIP / GeoLite Web 服务', thirdParty: true, docs: 'https://dev.maxmind.com/geoip/docs/web-services/' },
  abuseipdb: { name: 'AbuseIPDB', thirdParty: true, docs: 'https://docs.abuseipdb.com/' },
  rdap: { name: 'IANA RDAP Bootstrap + 区域互联网注册机构', thirdParty: true, docs: 'https://data.iana.org/rdap/' },
  tor: { name: 'Tor Project 公开出口列表', thirdParty: false, docs: 'https://check.torproject.org/torbulkexitlist' },
  dnsbl: { name: 'DNSBL（经 Cloudflare DoH 查询）', thirdParty: true, docs: 'https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/' },
};

export function mkRun(id: ProviderId, state: ProviderState, message: string, latencyMs: number | null = null): ProviderRun {
  const m = PROVIDER_META[id];
  return { id, name: m.name, state, latencyMs, message, thirdParty: m.thirdParty, docs: m.docs };
}

async function timed<T>(id: ProviderId, fn: () => Promise<{ data: T; message: string }>): Promise<AdapterOutput<T>> {
  const t0 = Date.now();
  try {
    const { data, message } = await fn();
    return { run: mkRun(id, 'ok', message, Date.now() - t0), data };
  } catch (e) {
    const ms = Date.now() - t0;
    if (e instanceof FetchError) {
      const state: ProviderState = e.kind === 'timeout' ? 'timeout' : e.kind === 'rate_limited' ? 'rate_limited' : 'error';
      return { run: mkRun(id, state, e.message, ms), data: null };
    }
    return { run: mkRun(id, 'error', `数据解析失败：${(e as Error).message}`, ms), data: null };
  }
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const bool = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);

// ───────────────────────── Cloudflare（仅检测本人连接时可用） ─────────────────────────

export interface CloudflareCf {
  asn?: number;
  asOrganization?: string;
  country?: string;
  region?: string;
  city?: string;
  colo?: string;
}

export function cloudflareFromCf(cf: CloudflareCf | undefined): AdapterOutput<{ asn: number | null; org: string | null; geo: GeoObservation; colo: string | null }> {
  if (!cf || (cf.asn === undefined && !cf.country)) {
    return { run: mkRun('cloudflare', 'error', '运行环境未提供 request.cf（本地开发环境常见）'), data: null };
  }
  return {
    run: mkRun('cloudflare', 'ok', `边缘节点 ${cf.colo ?? '未知'}`, 0),
    data: {
      asn: typeof cf.asn === 'number' ? cf.asn : null,
      org: str(cf.asOrganization),
      geo: { source: 'cloudflare', country: str(cf.country), region: str(cf.region), city: str(cf.city) },
      colo: str(cf.colo),
    },
  };
}

// ───────────────────────── IPinfo ─────────────────────────

export interface IpinfoData {
  geo: GeoObservation;
  asn: number | null;
  org: string | null;
  asnType: string | null;
  privacy: { vpn: boolean | null; proxy: boolean | null; tor: boolean | null; relay: boolean | null; hosting: boolean | null } | null;
}

export function ipinfo(ip: ParsedIp, env: Env): Promise<AdapterOutput<IpinfoData>> {
  if (!env.IPINFO_TOKEN) return Promise.resolve({ run: mkRun('ipinfo', 'not_configured', '未设置 IPINFO_TOKEN'), data: null });
  return timed('ipinfo', async () => {
    const j = await safeJson<Record<string, unknown>>(`https://ipinfo.io/${encodeURIComponent(ip.normalized)}/json`, {
      timeoutMs: 4000,
      headers: { Authorization: `Bearer ${env.IPINFO_TOKEN}` },
    });
    // org 形如 "AS13335 Cloudflare, Inc."
    const orgRaw = str(j.org);
    const m = orgRaw?.match(/^AS(\d+)\s+(.*)$/);
    const asnObj = (j.asn ?? null) as Record<string, unknown> | null;
    const priv = (j.privacy ?? null) as Record<string, unknown> | null;
    const data: IpinfoData = {
      geo: { source: 'ipinfo', country: str(j.country), region: str(j.region), city: str(j.city) },
      asn: m ? Number(m[1]) : asnObj && typeof asnObj.asn === 'string' ? Number(String(asnObj.asn).replace(/^AS/i, '')) || null : null,
      org: m ? m[2]! : str(asnObj?.name),
      asnType: str(asnObj?.type),
      privacy: priv
        ? { vpn: bool(priv.vpn), proxy: bool(priv.proxy), tor: bool(priv.tor), relay: bool(priv.relay), hosting: bool(priv.hosting) }
        : null,
    };
    return { data, message: priv ? '包含隐私检测字段' : '当前套餐未返回隐私检测字段（VPN/代理/托管分类未覆盖）' };
  });
}

// ───────────────────────── MaxMind ─────────────────────────

export interface MaxmindData {
  geo: GeoObservation;
  asn: number | null;
  org: string | null;
  network: string | null;
  userType: string | null;
}

export function maxmind(ip: ParsedIp, env: Env): Promise<AdapterOutput<MaxmindData>> {
  if (!env.MAXMIND_ACCOUNT_ID || !env.MAXMIND_LICENSE_KEY) {
    return Promise.resolve({ run: mkRun('maxmind', 'not_configured', '未设置 MAXMIND_ACCOUNT_ID / MAXMIND_LICENSE_KEY'), data: null });
  }
  const host = env.MAXMIND_SERVICE === 'geoip2' ? 'geoip.maxmind.com' : 'geolite.info';
  return timed('maxmind', async () => {
    const auth = btoa(`${env.MAXMIND_ACCOUNT_ID}:${env.MAXMIND_LICENSE_KEY}`);
    const j = await safeJson<Record<string, LooseJson>>(`https://${host}/geoip/v2.1/city/${encodeURIComponent(ip.normalized)}`, {
      timeoutMs: 4000,
      headers: { Authorization: `Basic ${auth}` },
    });
    const name = (o: LooseJson) => str(o?.names?.['zh-CN']) ?? str(o?.names?.en);
    const traits = j.traits ?? {};
    return {
      data: {
        geo: { source: 'maxmind', country: str(j.country?.iso_code), region: name(j.subdivisions?.[0]), city: name(j.city) },
        asn: typeof traits.autonomous_system_number === 'number' ? traits.autonomous_system_number : null,
        org: str(traits.autonomous_system_organization),
        network: str(traits.network),
        userType: str(traits.user_type),
      },
      message: host === 'geolite.info' ? 'GeoLite Web 服务' : 'GeoIP2 Web 服务',
    };
  });
}

// ───────────────────────── AbuseIPDB ─────────────────────────

export interface AbuseData {
  confidence: number;
  totalReports: number;
  distinctUsers: number;
  lastReportedAt: string | null;
  usageType: string | null;
  isp: string | null;
  country: string | null;
  isTor: boolean | null;
}

export function abuseipdb(ip: ParsedIp, env: Env): Promise<AdapterOutput<AbuseData>> {
  if (!env.ABUSEIPDB_API_KEY) return Promise.resolve({ run: mkRun('abuseipdb', 'not_configured', '未设置 ABUSEIPDB_API_KEY'), data: null });
  return timed('abuseipdb', async () => {
    const j = await safeJson<{ data?: Record<string, unknown> }>(
      `https://api.abuseipdb.com/api/v2/check?ipAddress=${encodeURIComponent(ip.normalized)}&maxAgeInDays=90`,
      { timeoutMs: 4000, headers: { Key: env.ABUSEIPDB_API_KEY! } },
    );
    const d = j.data;
    if (!d || typeof d.abuseConfidenceScore !== 'number') throw new Error('响应缺少 abuseConfidenceScore');
    return {
      data: {
        confidence: d.abuseConfidenceScore,
        totalReports: typeof d.totalReports === 'number' ? d.totalReports : 0,
        distinctUsers: typeof d.numDistinctUsers === 'number' ? d.numDistinctUsers : 0,
        lastReportedAt: str(d.lastReportedAt),
        usageType: str(d.usageType),
        isp: str(d.isp),
        country: str(d.countryCode),
        isTor: bool(d.isTor),
      },
      message: '统计期 90 天',
    };
  });
}

// ───────────────────────── RDAP（IANA Bootstrap → RIR） ─────────────────────────

interface Bootstrap {
  services: [string[], string[]][];
}
const bootstrapCache: Partial<Record<4 | 6, { at: number; data: Bootstrap }>> = {};
const BOOTSTRAP_TTL = 24 * 3600 * 1000;

async function loadBootstrap(family: 4 | 6): Promise<Bootstrap> {
  const c = bootstrapCache[family];
  if (c && Date.now() - c.at < BOOTSTRAP_TTL) return c.data;
  const data = await safeJson<Bootstrap>(`https://data.iana.org/rdap/ipv${family}.json`, { timeoutMs: 4000 });
  bootstrapCache[family] = { at: Date.now(), data };
  return data;
}

/** 在 bootstrap 中为地址找最长前缀匹配的 RDAP 服务（只返回白名单内的 https 地址） */
export function pickRdapBase(ip: ParsedIp, boot: Bootstrap, parse: (s: string) => ParsedIp | null): string | null {
  const total = ip.family === 4 ? 32 : 128;
  let best: { len: number; url: string } | null = null;
  for (const [prefixes, urls] of boot.services) {
    const url = urls.find((u) => isAllowedUrl(u));
    if (!url) continue;
    for (const p of prefixes) {
      const [addr, lenStr] = p.split('/');
      const base = parse(addr ?? '');
      const len = Number(lenStr);
      if (!base || base.family !== ip.family || !Number.isFinite(len)) continue;
      const shift = BigInt(total - len);
      if (ip.value >> shift === base.value >> shift && (!best || len > best.len)) best = { len, url };
    }
  }
  return best ? best.url : null;
}

function vcardFn(entity: LooseJson): string | null {
  const arr = entity?.vcardArray?.[1];
  if (!Array.isArray(arr)) return null;
  const fn = arr.find((x: LooseJson) => Array.isArray(x) && x[0] === 'fn');
  return fn ? str(fn[3]) : null;
}

export function parseRdap(j: LooseJson, registryHost: string): RdapSummary {
  const cidr = Array.isArray(j.cidr0_cidrs) && j.cidr0_cidrs[0]
    ? `${j.cidr0_cidrs[0].v4prefix ?? j.cidr0_cidrs[0].v6prefix}/${j.cidr0_cidrs[0].length}`
    : j.startAddress && j.endAddress ? `${j.startAddress} – ${j.endAddress}` : null;
  const entities: LooseJson[] = Array.isArray(j.entities) ? j.entities : [];
  const registrant = entities.find((e) => Array.isArray(e.roles) && e.roles.includes('registrant')) ?? entities[0];
  const events: LooseJson[] = Array.isArray(j.events) ? j.events : [];
  const ev = (action: string) => str(events.find((e) => e.eventAction === action)?.eventDate);
  const registry = registryHost.replace(/^rdap\.(db\.)?/, '').replace(/\.net$/, '').toUpperCase();
  return {
    registry,
    handle: str(j.handle),
    name: str(j.name),
    country: str(j.country)?.toUpperCase() ?? null,
    prefix: cidr,
    org: vcardFn(registrant),
    registered: ev('registration'),
    lastChanged: ev('last changed'),
  };
}

export function rdap(ip: ParsedIp, env: Env, parse: (s: string) => ParsedIp | null): Promise<AdapterOutput<RdapSummary>> {
  if (!enabled(env.ENABLE_RDAP)) return Promise.resolve({ run: mkRun('rdap', 'not_configured', 'ENABLE_RDAP=false'), data: null });
  return timed('rdap', async () => {
    const boot = await loadBootstrap(ip.family);
    const base = pickRdapBase(ip, boot, parse);
    if (!base) throw new Error('IANA Bootstrap 中没有匹配的 RDAP 服务');
    const url = new URL(`ip/${ip.normalized}`, base.endsWith('/') ? base : `${base}/`);
    const res = await safeFetch(url.toString(), { timeoutMs: 6000, headers: { Accept: 'application/rdap+json, application/json' }, maxRedirects: 3 });
    if (!res.ok) throw new FetchError(`HTTP ${res.status}`, 'http', res.status);
    const j = await res.json();
    return { data: parseRdap(j, new URL(res.url || url.toString()).hostname), message: `查询 ${url.hostname}` };
  });
}

// ───────────────────────── Tor 出口列表 ─────────────────────────

let torCache: { at: number; set: Set<string> } | null = null;
const TOR_TTL = 30 * 60 * 1000;

export function tor(ip: ParsedIp, env: Env): Promise<AdapterOutput<boolean | null>> {
  if (!enabled(env.ENABLE_TOR_LIST)) return Promise.resolve({ run: mkRun('tor', 'not_configured', 'ENABLE_TOR_LIST=false'), data: null });
  return timed('tor', async () => {
    if (!torCache || Date.now() - torCache.at > TOR_TTL) {
      let text: string | null = env.IP_CACHE ? await env.IP_CACHE.get('tor-exit-list') : null;
      if (!text) {
        const res = await safeFetch('https://check.torproject.org/torbulkexitlist', { timeoutMs: 5000 });
        if (!res.ok) throw new FetchError(`HTTP ${res.status}`, 'http', res.status);
        text = await res.text();
        if (env.IP_CACHE) await env.IP_CACHE.put('tor-exit-list', text, { expirationTtl: 1800 });
      }
      const set = new Set(text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')));
      if (set.size < 50) throw new Error('出口列表异常（条目过少）');
      torCache = { at: Date.now(), set };
    }
    // 公开批量列表只含 IPv4 出口；IPv6 地址无法用此列表判断
    if (ip.family === 6) return { data: null, message: '公开批量列表仅包含 IPv4 出口，IPv6 未覆盖' };
    const hit = torCache.set.has(ip.normalized);
    return { data: hit, message: `列表共 ${torCache.set.size} 个出口地址` };
  });
}

// ───────────────────────── DNSBL ─────────────────────────

export interface DnsblZone {
  name: string;
  zone: string;
  ipv6: boolean;
}

const ZONE_RE = /^(?=.{1,200}$)([a-z0-9-]+\.)+[a-z]{2,}$/i;

export function configuredZones(env: Env): DnsblZone[] {
  const zones: DnsblZone[] = [];
  if (env.SPAMHAUS_DQS_KEY && /^[a-z0-9]+$/i.test(env.SPAMHAUS_DQS_KEY)) {
    zones.push({ name: 'Spamhaus ZEN (DQS)', zone: `${env.SPAMHAUS_DQS_KEY}.zen.dq.spamhaus.net`, ipv6: true });
  }
  for (const part of (env.DNSBL_ZONES ?? '').split(',')) {
    const [name, zone] = part.split('=').map((s) => s.trim());
    if (name && zone && ZONE_RE.test(zone)) zones.push({ name, zone, ipv6: false });
  }
  return zones;
}

export interface DnsblData {
  checked: string[];
  listed: string[];
  errors: string[];
}

export function dnsbl(ip: ParsedIp, env: Env): Promise<AdapterOutput<DnsblData>> {
  const zones = configuredZones(env).filter((z) => ip.family === 4 || z.ipv6);
  if (zones.length === 0) {
    return Promise.resolve({ run: mkRun('dnsbl', 'not_configured', '未配置有合法查询权限的 DNSBL（SPAMHAUS_DQS_KEY 或 DNSBL_ZONES）'), data: null });
  }
  return timed('dnsbl', async () => {
    const rev = reverseForDnsbl(ip);
    const out: DnsblData = { checked: [], listed: [], errors: [] };
    await Promise.all(
      zones.map(async (z) => {
        try {
          const j = await safeJson<{ Status: number; Answer?: { type: number; data: string }[] }>(
            `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(`${rev}.${z.zone}`)}&type=A`,
            { timeoutMs: 3000, headers: { Accept: 'application/dns-json' } },
          );
          if (j.Status === 3) {
            out.checked.push(z.name); // NXDOMAIN = 未列入
            return;
          }
          const a = (j.Answer ?? []).filter((x) => x.type === 1).map((x) => x.data);
          if (j.Status !== 0) throw new Error(`DNS 状态码 ${j.Status}`);
          // 127.255.255.x 为 Spamhaus 等返回的错误代码（如公共解析器被拒），不能当作命中
          const errorCodes = a.filter((x) => x.startsWith('127.255.255.'));
          if (errorCodes.length) throw new Error(`名单返回错误代码 ${errorCodes[0]}`);
          out.checked.push(z.name);
          if (a.some((x) => x.startsWith('127.'))) out.listed.push(z.name);
        } catch (e) {
          out.errors.push(`${z.name}：${(e as Error).message}`);
        }
      }),
    );
    if (out.checked.length === 0) throw new FetchError(`全部名单查询失败：${out.errors.join('；')}`, 'network');
    return { data: out, message: `已查询 ${out.checked.length}/${zones.length} 个名单` };
  });
}
