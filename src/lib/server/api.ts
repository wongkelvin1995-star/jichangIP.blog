/**
 * Pages Functions 公共工具：JSON 响应、CORS、限流、访客 IP 获取、日志脱敏、IP 哈希。
 */
import { maskIp } from '../ip-validation';
import type { Env } from '../providers/env';

export const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

/** 访客相关接口：禁止任何共享缓存，避免把 A 的 IP 返回给 B */
export const PRIVATE_NO_STORE = 'private, no-store, max-age=0';

export function json(body: unknown, init: { status?: number; headers?: Record<string, string>; cache?: string } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': init.cache ?? PRIVATE_NO_STORE,
      Vary: 'Origin',
      'X-Robots-Tag': 'noindex, nofollow',
      ...SECURITY_HEADERS,
      ...init.headers,
    },
  });
}

export function apiError(status: number, code: string, message: string, headers?: Record<string, string>): Response {
  return json({ ok: false, error: { code, message } }, { status, headers });
}

export function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? env.SITE_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

/** 只对白名单来源返回 CORS 头；同源请求无需 CORS */
export function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  if (!origin) return {};
  const list = allowedOrigins(env);
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (!list.includes(origin) && !local) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '600',
  };
}

/** 跨站 POST 防护：带 Origin 且不在白名单内则拒绝 */
export function originAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  const self = new URL(request.url).origin;
  return origin === self || Object.keys(corsHeaders(request, env)).length > 0;
}

export function preflight(request: Request, env: Env): Response {
  const h = corsHeaders(request, env);
  if (!h['Access-Control-Allow-Origin']) return new Response(null, { status: 403 });
  return new Response(null, { status: 204, headers: h });
}

/** Cloudflare 写入的真实客户端 IP；本地开发时可能缺失或为回环地址 */
export function clientIp(request: Request): string | null {
  return request.headers.get('CF-Connecting-IP') ?? null;
}

/** SHA-256(salt + ip)，用于限流键与缓存键，不存储明文 IP */
export async function hashIp(ip: string, env: Env): Promise<string> {
  const data = new TextEncoder().encode(`${env.IP_HASH_SALT ?? 'airport-ip-default-salt'}|${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

/**
 * 单实例内存限流（固定窗口）。Cloudflare 隔离实例之间不共享，
 * 生产环境须同时配置 Cloudflare WAF Rate Limiting 规则（见 docs/PRIVACY-AND-SECURITY.md）。
 */
const buckets = new Map<string, { count: number; reset: number }>();
export function rateLimit(key: string, limit: number, windowMs: number): { ok: boolean; retryAfter: number } {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    return { ok: true, retryAfter: 0 };
  }
  b.count++;
  if (b.count > limit) return { ok: false, retryAfter: Math.ceil((b.reset - now) / 1000) };
  return { ok: true, retryAfter: 0 };
}

/** 脱敏日志：任何日志中的 IP 都只保留前缀 */
export function logSafe(event: string, detail: Record<string, unknown> = {}): void {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(detail)) clean[k] = /ip/i.test(k) && typeof v === 'string' ? maskIp(v) : v;
  console.log(JSON.stringify({ event, ...clean }));
}

/** 带大小上限的 JSON 请求体读取 */
export async function readJsonBody<T>(request: Request, maxBytes = 2048): Promise<T | null> {
  const ct = request.headers.get('Content-Type') ?? '';
  if (!ct.includes('application/json')) return null;
  const text = await request.text();
  if (text.length > maxBytes) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
