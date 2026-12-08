/**
 * 受控外部请求：固定域名白名单 + HTTPS + 超时 + 手动跟随有限重定向。
 * 所有第三方数据源必须通过 safeFetch 访问，防止 SSRF 与开放代理。
 */

export const STATIC_ALLOWED_HOSTS = new Set([
  'ipinfo.io',
  'api.ipinfo.io',
  'geolite.info',
  'geoip.maxmind.com',
  'api.abuseipdb.com',
  'data.iana.org',
  'rdap.arin.net',
  'rdap.db.ripe.net',
  'rdap.apnic.net',
  'rdap.lacnic.net',
  'rdap.afrinic.net',
  'check.torproject.org',
  'cloudflare-dns.com',
  'api.indexnow.org',
]);

export class FetchError extends Error {
  constructor(
    message: string,
    public kind: 'timeout' | 'blocked' | 'http' | 'network' | 'rate_limited',
    public status?: number,
  ) {
    super(message);
  }
}

export interface SafeFetchOptions {
  timeoutMs: number;
  headers?: Record<string, string>;
  extraAllowedHosts?: string[];
  maxRedirects?: number;
  method?: 'GET' | 'POST';
  body?: string;
}

export function isAllowedUrl(raw: string, extra: string[] = []): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== '443') return null;
  const host = u.hostname.toLowerCase();
  if (!STATIC_ALLOWED_HOSTS.has(host) && !extra.map((h) => h.toLowerCase()).includes(host)) return null;
  return u;
}

export async function safeFetch(raw: string, opts: SafeFetchOptions): Promise<Response> {
  let url = isAllowedUrl(raw, opts.extraAllowedHosts);
  if (!url) throw new FetchError('目标地址不在白名单内', 'blocked');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs);
  try {
    let redirects = opts.maxRedirects ?? 2;
    for (;;) {
      let res: Response;
      try {
        res = await fetch(url.toString(), {
          method: opts.method ?? 'GET',
          headers: { 'User-Agent': 'AirportIP-Inspector/1.0 (+https://jichangip.blog/methodology/)', ...opts.headers },
          body: opts.body,
          redirect: 'manual',
          signal: controller.signal,
        });
      } catch (e) {
        if (controller.signal.aborted) throw new FetchError('请求超时', 'timeout');
        throw new FetchError(`网络错误：${(e as Error).message}`, 'network');
      }
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        if (redirects-- <= 0) throw new FetchError('重定向次数过多', 'blocked');
        const next = isAllowedUrl(new URL(res.headers.get('location')!, url).toString(), opts.extraAllowedHosts);
        if (!next) throw new FetchError('重定向目标不在白名单内', 'blocked');
        url = next;
        continue;
      }
      if (res.status === 429) throw new FetchError('数据源限流或配额已用尽', 'rate_limited', 429);
      return res;
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function safeJson<T>(raw: string, opts: SafeFetchOptions): Promise<T> {
  const res = await safeFetch(raw, { ...opts, headers: { Accept: 'application/json', ...opts.headers } });
  if (!res.ok) throw new FetchError(`HTTP ${res.status}`, 'http', res.status);
  return (await res.json()) as T;
}
