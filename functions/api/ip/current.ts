/**
 * GET /api/ip/current
 * 返回服务器实际观察到的访问者出口地址与 Cloudflare 边缘连接信息。不调用任何第三方。
 */
import { checkPublicIp, parseIp } from '../../../src/lib/ip-validation';
import type { Env } from '../../../src/lib/providers/env';
import type { CloudflareCf } from '../../../src/lib/providers/sources';
import { clientIp, corsHeaders, json, preflight } from '../../../src/lib/server/api';

export const onRequestOptions: PagesFunction<Env> = ({ request, env }) => preflight(request, env);

export const onRequestGet: PagesFunction<Env> = ({ request, env }) => {
  const raw = clientIp(request);
  const parsed = parseIp(raw);
  const pub = checkPublicIp(raw);
  const cf = (request as unknown as { cf?: CloudflareCf & { httpProtocol?: string; tlsVersion?: string } }).cf;
  return json(
    {
      ok: true,
      observedAt: new Date().toISOString(),
      ip: parsed?.normalized ?? null,
      family: parsed?.family ?? null,
      isPublic: pub.ok,
      notPublicReason: pub.ok ? null : pub.message,
      edge: cf
        ? {
            asn: cf.asn ?? null,
            asOrganization: cf.asOrganization ?? null,
            country: cf.country ?? null,
            region: cf.region ?? null,
            city: cf.city ?? null,
            colo: cf.colo ?? null,
            httpProtocol: cf.httpProtocol ?? null,
            tlsVersion: cf.tlsVersion ?? null,
          }
        : null,
      source: 'cloudflare-connecting-ip',
    },
    { headers: corsHeaders(request, env) },
  );
};
