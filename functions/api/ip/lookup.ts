/**
 * POST /api/ip/lookup  { "ip": "<公网 IPv4/IPv6>", "consent": true }
 * 手动查询任意合法公网地址的公开情报。只返回目标地址的情报，绝不混入访问者本人的环境信息。
 */
import type { Env } from '../../../src/lib/providers/env';
import { apiError, clientIp, corsHeaders, originAllowed, preflight, readJsonBody } from '../../../src/lib/server/api';
import { runIntelligence } from '../../../src/lib/server/intel-handler';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const cors = corsHeaders(request, env);
  if (!originAllowed(request, env)) return apiError(403, 'origin_forbidden', '来源不被允许', cors);
  const body = await readJsonBody<{ ip?: unknown; consent?: unknown }>(request);
  if (!body) return apiError(400, 'bad_request', '请求体必须是 JSON 且不超过 2KB', cors);
  if (body.consent !== true) {
    return apiError(400, 'consent_required', '查询会把目标地址发送给第三方数据源，需要 consent: true', cors);
  }
  if (typeof body.ip !== 'string') return apiError(400, 'bad_request', '缺少 ip 字段', cors);
  return runIntelligence({
    rawIp: body.ip,
    mode: 'manual',
    requesterIp: clientIp(request),
    env,
    corsHeaders: cors,
    waitUntil,
  });
};

export const onRequestGet: PagesFunction<Env> = () =>
  apiError(405, 'method_not_allowed', '请使用 POST，避免查询目标出现在 URL 与日志中');
