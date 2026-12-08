/**
 * GET /api/network/ipv6
 * 应部署在「只有 AAAA 记录」的主机名上（如 v6.example）。若观察到的协议不是 IPv6，返回 familyMismatch=true。
 */
import { parseIp } from '../../../src/lib/ip-validation';
import type { Env } from '../../../src/lib/providers/env';
import { clientIp, corsHeaders, json, preflight } from '../../../src/lib/server/api';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = ({ request, env }) => {
  const p = parseIp(clientIp(request));
  const cf = (request as unknown as { cf?: { country?: string } }).cf;
  return json(
    { ok: true, expected: 6, ip: p?.normalized ?? null, family: p?.family ?? null, familyMismatch: p ? p.family !== 6 : null, country: cf?.country ?? null, observedAt: new Date().toISOString() },
    { headers: corsHeaders(request, env) },
  );
};
