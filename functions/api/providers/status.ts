/**
 * GET /api/providers/status
 * 返回各数据源的「配置状态」（不调用外部服务、不暴露任何密钥）。
 */
import type { Env } from '../../../src/lib/providers/env';
import { enabled } from '../../../src/lib/providers/env';
import { configuredZones, PROVIDER_META } from '../../../src/lib/providers/sources';
import { SCORING_VERSION } from '../../../src/lib/scoring/reputation';
import { corsHeaders, json, preflight } from '../../../src/lib/server/api';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = ({ request, env }) => {
  const zones = configuredZones(env);
  const providers = [
    { id: 'cloudflare', configured: true, note: '随部署自动可用（仅检测本人连接）' },
    { id: 'ipinfo', configured: !!env.IPINFO_TOKEN, note: env.IPINFO_TOKEN ? '已配置' : '需要 IPINFO_TOKEN' },
    { id: 'maxmind', configured: !!(env.MAXMIND_ACCOUNT_ID && env.MAXMIND_LICENSE_KEY), note: env.MAXMIND_LICENSE_KEY ? '已配置' : '需要 MAXMIND_ACCOUNT_ID 与 MAXMIND_LICENSE_KEY' },
    { id: 'abuseipdb', configured: !!env.ABUSEIPDB_API_KEY, note: env.ABUSEIPDB_API_KEY ? '已配置' : '需要 ABUSEIPDB_API_KEY' },
    { id: 'rdap', configured: enabled(env.ENABLE_RDAP), note: '公开服务，无需密钥' },
    { id: 'tor', configured: enabled(env.ENABLE_TOR_LIST), note: '公开列表，无需密钥（仅 IPv4）' },
    { id: 'dnsbl', configured: zones.length > 0, note: zones.length ? `${zones.length} 个名单` : '需要 SPAMHAUS_DQS_KEY 或 DNSBL_ZONES' },
  ].map((p) => ({ ...p, ...PROVIDER_META[p.id as keyof typeof PROVIDER_META] }));
  return json(
    {
      ok: true,
      scoringVersion: env.SCORING_VERSION ?? SCORING_VERSION,
      providers,
      infrastructure: { dnsProbe: !!env.DNS_PROBE_RESULTS_URL },
    },
    { headers: corsHeaders(request, env), cache: 'public, max-age=60' },
  );
};
