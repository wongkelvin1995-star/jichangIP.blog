/**
 * POST /api/network/dns  { "token": "<客户端生成的随机标识>" }
 * 从管理员配置的自建 DNS 检测设施取回该标识对应的解析器观测结果。
 * 未配置 DNS_PROBE_RESULTS_URL 时明确返回 not_configured，绝不伪造结果。
 *
 * 结果接口约定（自建设施需实现）：
 *   GET {DNS_PROBE_RESULTS_URL}?token=<token>  (Authorization: Bearer DNS_PROBE_RESULTS_TOKEN)
 *   → { "resolvers": [ { "ip": "…", "country": "JP", "asn": 13335, "org": "…" } ] }
 */
import { checkPublicIp } from '../../../src/lib/ip-validation';
import type { Env } from '../../../src/lib/providers/env';
import { FetchError, safeJson } from '../../../src/lib/providers/http';
import { apiError, corsHeaders, json, originAllowed, preflight, readJsonBody } from '../../../src/lib/server/api';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = () => apiError(405, 'method_not_allowed', '请使用 POST');

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const cors = corsHeaders(request, env);
  if (!originAllowed(request, env)) return apiError(403, 'origin_forbidden', '来源不被允许', cors);
  if (!env.DNS_PROBE_RESULTS_URL) {
    return json({ ok: true, status: 'not_configured', message: 'DNS 检测设施尚未部署（需要自建权威 DNS 记录解析器来源）', resolvers: [] }, { headers: cors });
  }
  const body = await readJsonBody<{ token?: unknown }>(request);
  const token = typeof body?.token === 'string' ? body.token : '';
  if (!/^[a-z0-9]{16,40}$/.test(token)) return apiError(400, 'bad_token', 'token 格式无效', cors);

  let host: string;
  try {
    const u = new URL(env.DNS_PROBE_RESULTS_URL);
    if (u.protocol !== 'https:') throw new Error();
    host = u.hostname;
  } catch {
    return apiError(500, 'misconfigured', 'DNS_PROBE_RESULTS_URL 配置无效', cors);
  }

  try {
    const url = new URL(env.DNS_PROBE_RESULTS_URL);
    url.searchParams.set('token', token);
    const j = await safeJson<{ resolvers?: Array<Record<string, unknown>> }>(url.toString(), {
      timeoutMs: 5000,
      extraAllowedHosts: [host],
      headers: env.DNS_PROBE_RESULTS_TOKEN ? { Authorization: `Bearer ${env.DNS_PROBE_RESULTS_TOKEN}` } : {},
    });
    const resolvers = (j.resolvers ?? [])
      .slice(0, 20)
      .map((r) => {
        const c = checkPublicIp(r.ip);
        return c.ok
          ? {
              ip: c.ip.normalized,
              country: typeof r.country === 'string' ? r.country.slice(0, 2).toUpperCase() : null,
              asn: typeof r.asn === 'number' ? r.asn : null,
              org: typeof r.org === 'string' ? r.org.slice(0, 120) : null,
            }
          : null;
      })
      .filter(Boolean);
    return json({ ok: true, status: resolvers.length ? 'ok' : 'empty', resolvers }, { headers: cors });
  } catch (e) {
    const timeout = e instanceof FetchError && e.kind === 'timeout';
    return json({ ok: true, status: timeout ? 'timeout' : 'error', message: (e as Error).message, resolvers: [] }, { headers: cors });
  }
};
