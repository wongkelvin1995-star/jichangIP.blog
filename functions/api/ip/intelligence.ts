/**
 * GET /api/ip/intelligence?consent=1
 * 对「访问者本人」当前出口 IP 执行公开情报查询。必须带 consent=1（用户已同意把 IP 发送给第三方数据源）。
 */
import type { Env } from '../../../src/lib/providers/env';
import type { CloudflareCf } from '../../../src/lib/providers/sources';
import { apiError, clientIp, corsHeaders, preflight } from '../../../src/lib/server/api';
import { runIntelligence } from '../../../src/lib/server/intel-handler';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const cors = corsHeaders(request, env);
  const url = new URL(request.url);
  if (url.searchParams.get('consent') !== '1') {
    return apiError(400, 'consent_required', '调用第三方信誉数据库前需要用户明确同意（consent=1）', cors);
  }
  const ip = clientIp(request);
  return runIntelligence({
    rawIp: ip,
    mode: 'self',
    requesterIp: ip,
    env,
    cf: (request as unknown as { cf?: CloudflareCf }).cf,
    corsHeaders: cors,
    waitUntil,
  });
};
