/**
 * GET /api/network/exit
 * 多出口一致性探针：可部署在多个主机名 / 区域上，返回该端点观察到的出口地址。
 * 对白名单来源开放 CORS，响应禁止缓存。
 */
import { parseIp } from '../../../src/lib/ip-validation';
import type { Env } from '../../../src/lib/providers/env';
import { clientIp, corsHeaders, json, preflight } from '../../../src/lib/server/api';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = ({ request, env }) => {
  const p = parseIp(clientIp(request));
  const cf = (request as unknown as { cf?: { colo?: string } }).cf;
  return json(
    { ok: true, ip: p?.normalized ?? null, family: p?.family ?? null, endpoint: new URL(request.url).host, colo: cf?.colo ?? null, observedAt: new Date().toISOString() },
    { headers: corsHeaders(request, env) },
  );
};
