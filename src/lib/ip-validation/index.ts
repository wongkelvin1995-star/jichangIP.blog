/**
 * IP 地址解析、规范化与公网合法性验证。
 * 服务端（Pages Functions）和浏览器端共用，不依赖任何运行时 API。
 */

export type IpFamily = 4 | 6;

export interface ParsedIp {
  family: IpFamily;
  /** 规范化后的文本形式（IPv4 点分十进制；IPv6 RFC 5952 压缩小写） */
  normalized: string;
  value: bigint;
}

export type IpCheckReason =
  | 'invalid'
  | 'private'
  | 'loopback'
  | 'link-local'
  | 'shared-cgnat'
  | 'documentation'
  | 'multicast'
  | 'reserved'
  | 'unspecified'
  | 'benchmark'
  | 'unique-local'
  | 'not-global-unicast';

export type IpCheckResult =
  | { ok: true; ip: ParsedIp }
  | { ok: false; reason: IpCheckReason; message: string };

const REASON_TEXT: Record<IpCheckReason, string> = {
  invalid: '不是合法的 IPv4 或 IPv6 地址',
  private: '私有网络地址（RFC 1918），不在公网路由',
  loopback: '本机回环地址',
  'link-local': '链路本地地址',
  'shared-cgnat': '运营商级 NAT 共享地址（RFC 6598），不是公网地址',
  documentation: '文档示例地址（仅用于教学，不属于真实网络）',
  multicast: '组播地址',
  reserved: 'IANA 保留或特殊用途地址',
  unspecified: '未指定地址',
  benchmark: '网络基准测试保留地址（RFC 2544）',
  'unique-local': 'IPv6 唯一本地地址（ULA），不在公网路由',
  'not-global-unicast': '不属于 IPv6 全球单播地址空间',
};

const MAX_INPUT = 64;

export function parseIPv4(input: string): ParsedIp | null {
  const parts = input.split('.');
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const p of parts) {
    // 拒绝前导零（避免八进制歧义）、空段及非数字
    if (!/^(0|[1-9]\d{0,2})$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    value = (value << 8n) | BigInt(n);
  }
  return { family: 4, normalized: parts.map(Number).join('.'), value };
}

export function parseIPv6(input: string): ParsedIp | null {
  let s = input.toLowerCase();
  // 拒绝 zone id（fe80::1%eth0）与方括号
  if (s.includes('%') || s.includes('[') || s.includes(']')) return null;
  if (!/^[0-9a-f:.]+$/.test(s)) return null;

  // 末尾内嵌 IPv4（::ffff:192.0.2.1）
  let tailV4: number[] | null = null;
  const lastColon = s.lastIndexOf(':');
  if (s.includes('.')) {
    const v4 = parseIPv4(s.slice(lastColon + 1));
    if (!v4) return null;
    const n = Number(v4.value);
    tailV4 = [(n >>> 16) & 0xffff, n & 0xffff];
    s = s.slice(0, lastColon + 1) + '0:0';
  }

  const dbl = s.split('::');
  if (dbl.length > 2) return null;
  const head = dbl[0] ? dbl[0].split(':') : [];
  const tail = dbl.length === 2 && dbl[1] ? dbl[1].split(':') : [];
  const groupsRe = /^[0-9a-f]{1,4}$/;
  for (const g of [...head, ...tail]) if (!groupsRe.test(g)) return null;

  let groups: number[];
  if (dbl.length === 2) {
    const missing = 8 - head.length - tail.length;
    if (missing < 1) return null;
    groups = [...head, ...Array<string>(missing).fill('0'), ...tail].map((g) => parseInt(g, 16));
  } else {
    if (head.length !== 8) return null;
    groups = head.map((g) => parseInt(g, 16));
  }
  if (tailV4) {
    groups[6] = tailV4[0]!;
    groups[7] = tailV4[1]!;
  }
  let value = 0n;
  for (const g of groups) value = (value << 16n) | BigInt(g);
  return { family: 6, normalized: formatIPv6(groups), value };
}

/** RFC 5952 规范文本：小写、去前导零、最长连续零组（≥2）压缩为 :: */
function formatIPv6(groups: number[]): string {
  let bestStart = -1;
  let bestLen = 0;
  for (let i = 0; i < 8; ) {
    if (groups[i] === 0) {
      let j = i;
      while (j < 8 && groups[j] === 0) j++;
      if (j - i > bestLen && j - i >= 2) {
        bestStart = i;
        bestLen = j - i;
      }
      i = j;
    } else i++;
  }
  const hex = groups.map((g) => g.toString(16));
  if (bestStart < 0) return hex.join(':');
  const left = hex.slice(0, bestStart).join(':');
  const right = hex.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

export function parseIp(raw: unknown): ParsedIp | null {
  if (typeof raw !== 'string') return null;
  const input = raw.trim();
  if (!input || input.length > MAX_INPUT) return null;
  if (input.includes(':')) {
    const v6 = parseIPv6(input);
    if (!v6) return null;
    // IPv4 映射地址 ::ffff:a.b.c.d 统一按 IPv4 处理
    if (v6.value >> 32n === 0xffffn) {
      const n = Number(v6.value & 0xffffffffn);
      return parseIPv4([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'));
    }
    return v6;
  }
  return parseIPv4(input);
}

interface Range {
  base: bigint;
  bits: number;
  reason: IpCheckReason;
}

function cidr(text: string, reason: IpCheckReason): Range {
  const [addr, len] = text.split('/') as [string, string];
  const p = parseIp(addr);
  if (!p) throw new Error(`bad cidr ${text}`);
  return { base: p.value, bits: Number(len), reason };
}

// IANA IPv4 Special-Purpose Address Registry 中不可全球路由的块（以及文档地址）
const V4_BLOCKED: Range[] = [
  cidr('0.0.0.0/8', 'unspecified'),
  cidr('10.0.0.0/8', 'private'),
  cidr('100.64.0.0/10', 'shared-cgnat'),
  cidr('127.0.0.0/8', 'loopback'),
  cidr('169.254.0.0/16', 'link-local'),
  cidr('172.16.0.0/12', 'private'),
  cidr('192.0.0.0/24', 'reserved'),
  cidr('192.0.2.0/24', 'documentation'),
  cidr('192.88.99.0/24', 'reserved'),
  cidr('192.168.0.0/16', 'private'),
  cidr('198.18.0.0/15', 'benchmark'),
  cidr('198.51.100.0/24', 'documentation'),
  cidr('203.0.113.0/24', 'documentation'),
  cidr('224.0.0.0/4', 'multicast'),
  cidr('240.0.0.0/4', 'reserved'),
];

// IPv6：只允许 2000::/3 全球单播，再排除其中的特殊用途块
const V6_GLOBAL = cidr('2000::/3', 'not-global-unicast');
const V6_BLOCKED: Range[] = [
  cidr('2001::/23', 'reserved'),
  cidr('2001:db8::/32', 'documentation'),
  cidr('2002::/16', 'reserved'),
  cidr('3fff::/20', 'documentation'),
];
const V6_OUTSIDE_HINTS: Range[] = [
  cidr('::/128', 'unspecified'),
  cidr('::1/128', 'loopback'),
  cidr('fc00::/7', 'unique-local'),
  cidr('fe80::/10', 'link-local'),
  cidr('ff00::/8', 'multicast'),
];

function inRange(ip: ParsedIp, r: Range): boolean {
  const total = ip.family === 4 ? 32 : 128;
  const shift = BigInt(total - r.bits);
  return ip.value >> shift === r.base >> shift;
}

/** 校验是否为可查询的公网 IP：私有、保留、文档、组播等地址一律拒绝 */
export function checkPublicIp(raw: unknown): IpCheckResult {
  const ip = parseIp(raw);
  if (!ip) return { ok: false, reason: 'invalid', message: REASON_TEXT.invalid };
  if (ip.family === 4) {
    for (const r of V4_BLOCKED) {
      if (inRange(ip, r)) return { ok: false, reason: r.reason, message: REASON_TEXT[r.reason] };
    }
    if (ip.normalized === '255.255.255.255') {
      return { ok: false, reason: 'reserved', message: REASON_TEXT.reserved };
    }
    return { ok: true, ip };
  }
  if (!inRange(ip, V6_GLOBAL)) {
    const hint = V6_OUTSIDE_HINTS.find((r) => inRange(ip, r));
    const reason = hint?.reason ?? 'not-global-unicast';
    return { ok: false, reason, message: REASON_TEXT[reason] };
  }
  for (const r of V6_BLOCKED) {
    if (inRange(ip, r)) return { ok: false, reason: r.reason, message: REASON_TEXT[r.reason] };
  }
  return { ok: true, ip };
}

/** 脱敏显示：IPv4 保留前两段，IPv6 保留前三组 */
export function maskIp(raw: string | null | undefined): string {
  if (!raw) return '—';
  const ip = parseIp(raw);
  if (!ip) return '***';
  if (ip.family === 4) {
    const [a, b] = ip.normalized.split('.');
    return `${a}.${b}.*.*`;
  }
  const full = expandIPv6(ip.value);
  return `${full.slice(0, 3).join(':')}:****:****`;
}

function expandIPv6(value: bigint): string[] {
  const out: string[] = [];
  for (let i = 7; i >= 0; i--) out.push(((value >> BigInt(i * 16)) & 0xffffn).toString(16));
  return out;
}

/** 将 IPv4 反转为 DNSBL 查询前缀，如 192.0.2.1 → 1.2.0.192；IPv6 按半字节反转 */
export function reverseForDnsbl(ip: ParsedIp): string {
  if (ip.family === 4) return ip.normalized.split('.').reverse().join('.');
  const hex = ip.value.toString(16).padStart(32, '0');
  return hex.split('').reverse().join('.');
}
