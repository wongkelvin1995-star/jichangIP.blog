/**
 * GET /api/network/latency
 * 极小响应体，供浏览器测量真实往返耗时（由客户端多次采样取中位数）。
 */
import type { Env } from '../../../src/lib/providers/env';
import { corsHeaders, json, preflight, rateLimit, clientIp, hashIp, apiError } from '../../../src/lib/server/api';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const ip = clientIp(request);
  const rl = rateLimit(`lat:${ip ? await hashIp(ip, env) : 'anon'}`, 60, 60_000);
  if (!rl.ok) return apiError(429, 'rate_limited', '请求过于频繁', corsHeaders(request, env));
  const cf = (request as unknown as { cf?: { colo?: string } }).cf;
  return json({ ok: true, t: Date.now(), colo: cf?.colo ?? null }, { headers: corsHeaders(request, env) });
};
