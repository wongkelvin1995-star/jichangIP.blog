/**
 * GET /api/network/ipv4
 * 应部署在「只有 A 记录」的主机名上（如 v4.example）。若观察到的协议不是 IPv4，
 * 返回 familyMismatch=true，提示管理员该主机名并非单栈，结果不可用于 IPv4 判断。
 */
import { parseIp } from '../../../src/lib/ip-validation';
import type { Env } from '../../../src/lib/providers/env';
import { clientIp, corsHeaders, json, preflight } from '../../../src/lib/server/api';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = ({ request, env }) => {
  const p = parseIp(clientIp(request));
  const cf = (request as unknown as { cf?: { country?: string } }).cf;
  return json(
    { ok: true, expected: 4, ip: p?.normalized ?? null, family: p?.family ?? null, familyMismatch: p ? p.family !== 4 : null, country: cf?.country ?? null, observedAt: new Date().toISOString() },
    { headers: corsHeaders(request, env) },
  );
};
