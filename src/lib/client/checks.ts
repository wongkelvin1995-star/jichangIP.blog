/**
 * 浏览器端真实检测：WebRTC、延迟、浏览器环境、服务连通性、IPv4/IPv6 与多出口探针、DNS 设施。
 * 所有函数都返回真实观测结果；失败、超时、不支持都如实返回，不会被当作通过。
 */
import { checkPublicIp, parseIp } from '../ip-validation';

export class TimeoutError extends Error {}

export function withTimeout(ms: number, outer?: AbortSignal): { signal: AbortSignal; clear: () => void; timedOut: () => boolean } {
  const ctrl = new AbortController();
  let timed = false;
  const t = setTimeout(() => {
    timed = true;
    ctrl.abort();
  }, ms);
  const onOuter = () => ctrl.abort();
  outer?.addEventListener('abort', onOuter);
  return {
    signal: ctrl.signal,
    clear: () => {
      clearTimeout(t);
      outer?.removeEventListener('abort', onOuter);
    },
    timedOut: () => timed,
  };
}

export async function fetchJson<T>(url: string, opts: { timeoutMs: number; signal?: AbortSignal; method?: 'GET' | 'POST'; body?: unknown; credentials?: RequestCredentials }): Promise<{ status: number; data: T }> {
  const t = withTimeout(opts.timeoutMs, opts.signal);
  try {
    const res = await fetch(url, {
      method: opts.method ?? 'GET',
      headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
      credentials: opts.credentials ?? 'same-origin',
      signal: t.signal,
    });
    const data = (await res.json()) as T;
    return { status: res.status, data };
  } catch (e) {
    if (t.timedOut()) throw new TimeoutError('请求超时');
    throw e;
  } finally {
    t.clear();
  }
}

// ───────────── WebRTC ─────────────

export interface WebrtcCandidate {
  type: string;
  address: string;
  kind: 'mdns' | 'private' | 'public' | 'other';
}

export interface WebrtcResult {
  supported: boolean;
  completed: boolean;
  candidates: WebrtcCandidate[];
  publicIps: string[];
  error?: string;
}

export async function webrtcCheck(stunUrl: string, timeoutMs = 6000, signal?: AbortSignal): Promise<WebrtcResult> {
  const RTC = (globalThis as unknown as { RTCPeerConnection?: typeof RTCPeerConnection }).RTCPeerConnection;
  if (!RTC) return { supported: false, completed: false, candidates: [], publicIps: [] };
  const pc = new RTC({ iceServers: [{ urls: stunUrl }] });
  const found = new Map<string, WebrtcCandidate>();
  let completed = false;
  try {
    pc.createDataChannel('airport-ip-probe');
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      const stop = () => { clearTimeout(timer); resolve(); };
      signal?.addEventListener('abort', stop);
      pc.onicecandidate = (ev) => {
        if (!ev.candidate) { completed = true; stop(); return; }
        const parts = ev.candidate.candidate.split(' ');
        const address = parts[4] ?? '';
        const typIdx = parts.indexOf('typ');
        const type = typIdx >= 0 ? parts[typIdx + 1] ?? 'unknown' : 'unknown';
        let kind: WebrtcCandidate['kind'] = 'other';
        if (address.endsWith('.local')) kind = 'mdns';
        else if (parseIp(address)) kind = checkPublicIp(address).ok ? 'public' : 'private';
        found.set(`${type}|${address}`, { type, address, kind });
      };
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(stop);
    });
  } catch (e) {
    return { supported: true, completed: false, candidates: [], publicIps: [], error: (e as Error).message };
  } finally {
    pc.close();
  }
  const candidates = [...found.values()];
  const publicIps = [...new Set(candidates.filter((c) => c.kind === 'public').map((c) => parseIp(c.address)!.normalized))];
  return { supported: true, completed, candidates, publicIps };
}

// ───────────── 延迟 ─────────────

export interface LatencyResult {
  samples: number[];
  median: number | null;
  min: number | null;
  max: number | null;
  failed: number;
  warmup: number | null;
}

export async function latencyCheck(url: string, count = 6, signal?: AbortSignal): Promise<LatencyResult> {
  const samples: number[] = [];
  let failed = 0;
  let warmup: number | null = null;
  for (let i = 0; i < count; i++) {
    if (signal?.aborted) break;
    const t0 = performance.now();
    try {
      const t = withTimeout(4000, signal);
      const res = await fetch(`${url}?n=${i}`, { cache: 'no-store', signal: t.signal });
      await res.arrayBuffer();
      t.clear();
      if (!res.ok) { failed++; continue; }
      const ms = performance.now() - t0;
      // 第一次请求包含连接建立开销，单独记录，不计入样本
      if (i === 0) warmup = ms;
      else samples.push(ms);
    } catch {
      failed++;
    }
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = sorted.length ? (sorted.length % 2 ? sorted[(sorted.length - 1) / 2]! : (sorted[sorted.length / 2 - 1]! + sorted[sorted.length / 2]!) / 2) : null;
  return { samples, median: mid, min: sorted[0] ?? null, max: sorted[sorted.length - 1] ?? null, failed, warmup };
}

// ───────────── 浏览器环境（本地计算，不上传） ─────────────

export interface BrowserEnv {
  language: string;
  languages: string[];
  timeZone: string;
  utcOffset: string;
  features: { name: string; ok: boolean }[];
}

export function browserEnv(): BrowserEnv {
  const off = -new Date().getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const hh = String(Math.floor(Math.abs(off) / 60)).padStart(2, '0');
  const mm = String(Math.abs(off) % 60).padStart(2, '0');
  return {
    language: navigator.language,
    languages: [...(navigator.languages ?? [])].slice(0, 5),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    utcOffset: `UTC${sign}${hh}:${mm}`,
    features: [
      { name: 'Fetch API', ok: typeof fetch === 'function' },
      { name: 'WebRTC', ok: typeof (globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection === 'function' },
      { name: 'Web Crypto', ok: !!globalThis.crypto?.subtle },
      { name: 'Intl 国际化', ok: typeof Intl === 'object' },
      { name: 'Cookie 可用', ok: navigator.cookieEnabled },
    ],
  };
}

// ───────────── 服务连通性 ─────────────

export interface ConnectivityItem {
  name: string;
  url: string;
  state: 'reachable' | 'failed' | 'timeout';
  ms: number | null;
}

/** 以 no-cors 方式请求公开资源：只能判断“网络层是否可达”，不读取内容、不携带 Cookie */
export async function connectivityCheck(list: { name: string; url: string }[], signal?: AbortSignal): Promise<ConnectivityItem[]> {
  return Promise.all(
    list.map(async ({ name, url }) => {
      const t = withTimeout(6000, signal);
      const t0 = performance.now();
      try {
        await fetch(`${url}?_=${Date.now()}`, { mode: 'no-cors', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', signal: t.signal });
        return { name, url, state: 'reachable' as const, ms: Math.round(performance.now() - t0) };
      } catch {
        return { name, url, state: t.timedOut() ? ('timeout' as const) : ('failed' as const), ms: null };
      } finally {
        t.clear();
      }
    }),
  );
}

// ───────────── 探针（IPv4 / IPv6 / 多出口） ─────────────

export interface ProbeResult {
  url: string;
  state: 'ok' | 'unavailable' | 'timeout' | 'bad_response';
  ip: string | null;
  family: 4 | 6 | null;
  country: string | null;
}

export async function probe(url: string, signal?: AbortSignal): Promise<ProbeResult> {
  try {
    const { data } = await fetchJson<{ ip?: string; country?: string }>(url, { timeoutMs: 5000, signal, credentials: 'omit' });
    const p = parseIp(data.ip);
    if (!p) return { url, state: 'bad_response', ip: null, family: null, country: null };
    return { url, state: 'ok', ip: p.normalized, family: p.family, country: typeof data.country === 'string' ? data.country : null };
  } catch (e) {
    // 该协议不可用时（如没有 IPv6），连接会直接失败
    return { url, state: e instanceof TimeoutError ? 'timeout' : 'unavailable', ip: null, family: null, country: null };
  }
}

// ───────────── DNS 检测设施 ─────────────

export interface DnsResult {
  status: 'ok' | 'empty' | 'not_configured' | 'timeout' | 'error';
  resolvers: { ip: string; country: string | null; asn: number | null; org: string | null }[];
  message?: string;
}

export async function dnsCheck(probeDomain: string | null, signal?: AbortSignal): Promise<DnsResult> {
  if (!probeDomain) return { status: 'not_configured', resolvers: [], message: '未配置 PUBLIC_DNS_PROBE_DOMAIN' };
  const token = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 24);
  try {
    // 触发浏览器解析唯一子域名；权威服务器记录发起解析的解析器地址
    await fetch(`https://${token}.${probeDomain}/`, { mode: 'no-cors', credentials: 'omit', cache: 'no-store', signal }).catch(() => undefined);
    await new Promise((r) => setTimeout(r, 1500));
    const { data } = await fetchJson<DnsResult>('/api/network/dns', { timeoutMs: 8000, method: 'POST', body: { token }, signal });
    return data;
  } catch (e) {
    return { status: e instanceof TimeoutError ? 'timeout' : 'error', resolvers: [], message: (e as Error).message };
  }
}
