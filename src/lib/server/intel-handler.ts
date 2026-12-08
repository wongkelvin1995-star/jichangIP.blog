/** /api/ip/intelligence 与 /api/ip/lookup 共用的执行逻辑：限流 → 缓存 → 数据源 → 评分 */
import { checkPublicIp } from '../ip-validation';
import type { Env } from '../providers/env';
import { gatherIntelligence } from '../providers/intelligence';
import type { CloudflareCf } from '../providers/sources';
import { computeReputation } from '../scoring/reputation';
import type { IntelligenceResult } from '../types';
import { apiError, hashIp, json, logSafe, rateLimit } from './api';

const CACHE_TTL_SECONDS = 1800;

interface CacheLike {
  match(req: Request): Promise<Response | undefined>;
  put(req: Request, res: Response): Promise<void>;
}

function edgeCache(): CacheLike | null {
  const c = (globalThis as unknown as { caches?: { default?: CacheLike } }).caches;
  return c?.default ?? null;
}

export async function runIntelligence(opts: {
  rawIp: string | null;
  mode: 'self' | 'manual';
  requesterIp: string | null;
  env: Env;
  cf?: CloudflareCf;
  corsHeaders: Record<string, string>;
  waitUntil?: (p: Promise<unknown>) => void;
}): Promise<Response> {
  const { env, mode, corsHeaders } = opts;

  // 限流按请求者计；本地无 IP 时使用固定键
  const rlKey = opts.requesterIp ? await hashIp(opts.requesterIp, env) : 'anonymous';
  const rl = rateLimit(`intel:${rlKey}`, mode === 'manual' ? 10 : 6, 60_000);
  if (!rl.ok) {
    return apiError(429, 'rate_limited', `请求过于频繁，请 ${rl.retryAfter} 秒后再试`, { ...corsHeaders, 'Retry-After': String(rl.retryAfter) });
  }

  const check = checkPublicIp(opts.rawIp);
  if (!check.ok) {
    const msg = mode === 'self' ? `服务器观察到的地址无法用于公网情报查询：${check.message}` : check.message;
    return apiError(422, `ip_${check.reason}`, msg, corsHeaders);
  }
  const ip = check.ip;

  // 边缘缓存：键为 IP 哈希 + 模式（自检模式含 Cloudflare 连接信息，与手动查询分开）
  const cache = edgeCache();
  const cacheKey = new Request(`https://intel-cache.internal/${mode}/${await hashIp(ip.normalized, env)}`);
  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => undefined);
    if (hit) {
      const body = (await hit.json()) as { intelligence: IntelligenceResult };
      // 缓存中不保存明文 IP，读取时用本次请求的地址还原
      body.intelligence.subject.ip = ip.normalized;
      return json({ ok: true, cached: true, ...body, reputation: computeReputation(body.intelligence.signals) }, { headers: corsHeaders });
    }
  }

  let intelligence: IntelligenceResult;
  try {
    intelligence = await gatherIntelligence(ip, env, { mode, cf: opts.cf });
  } catch (e) {
    logSafe('intel_error', { ip: ip.normalized, message: (e as Error).message });
    return apiError(502, 'intel_failed', '数据源汇总失败', corsHeaders);
  }

  // 只缓存至少有一个数据源成功的结果
  if (cache && intelligence.providers.some((p) => p.state === 'ok')) {
    const stored = { ...intelligence, subject: { ...intelligence.subject, ip: '' } };
    const put = cache.put(cacheKey, new Response(JSON.stringify({ intelligence: stored }), { headers: { 'Cache-Control': `max-age=${CACHE_TTL_SECONDS}` } })).catch(() => undefined);
    if (opts.waitUntil) opts.waitUntil(put);
    else await put;
  }

  return json({ ok: true, cached: false, intelligence, reputation: computeReputation(intelligence.signals) }, { headers: corsHeaders });
}
