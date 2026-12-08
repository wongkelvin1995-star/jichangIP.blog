/**
 * 网络环境一致性评分 V1.0 —— 与 IP 信誉评分完全独立。
 * 只对证据充分且适用的项目评分；无法检测的项目不计为通过，也不计入分母。
 * 不一致结果给出中性解释（分流、双栈差异、跨地区使用都可能造成不一致）。
 */

export type ConsistencyKey = 'multiExit' | 'dns' | 'webrtc' | 'ipFamilies' | 'geo';

export const CONSISTENCY_WEIGHTS: Record<ConsistencyKey, { label: string; weight: number }> = {
  multiExit: { label: '多出口一致性', weight: 25 },
  dns: { label: 'DNS 环境一致性', weight: 25 },
  webrtc: { label: 'WebRTC 地址一致性', weight: 20 },
  ipFamilies: { label: 'IPv4/IPv6 出口关系', weight: 15 },
  geo: { label: '多库定位一致性', weight: 15 },
};

/** 最少需要覆盖的权重，低于此值不出数值评分 */
export const MIN_CONSISTENCY_WEIGHT = 50;

export interface ConsistencyInput {
  /** 各受控端点观察到的出口地址（已去除失败的端点） */
  exitIps: string[];
  /** 出口国家（主要定位来源） */
  exitCountry: string | null;
  /** DNS 解析器所在国家；null = 未检测 */
  dnsResolverCountries: string[] | null;
  /** WebRTC 返回的公网候选地址；null = 未检测；[] = 未返回公网候选 */
  webrtcPublicIps: string[] | null;
  /** IPv4 / IPv6 出口：undefined = 未检测，null = 检测了但该协议不可用 */
  ipv4: { ip: string; country: string | null } | null | undefined;
  ipv6: { ip: string; country: string | null } | null | undefined;
  /** 多个定位来源给出的国家代码 */
  geoCountries: string[];
}

export interface ConsistencyItem {
  key: ConsistencyKey;
  label: string;
  weight: number;
  applicable: boolean;
  /** 0–1，仅 applicable 时有效 */
  value: number | null;
  explanation: string;
}

export interface ConsistencyResult {
  items: ConsistencyItem[];
  coveredWeight: number;
  score: number | null;
  notes: string[];
}

const uniq = <T,>(a: T[]) => [...new Set(a)];

export function computeConsistency(input: ConsistencyInput): ConsistencyResult {
  const items: ConsistencyItem[] = [];
  const W = CONSISTENCY_WEIGHTS;

  // 多出口
  {
    const ips = uniq(input.exitIps);
    if (input.exitIps.length < 2) {
      items.push({ key: 'multiExit', ...W.multiExit, applicable: false, value: null, explanation: '可用的受控检测端点少于 2 个，无法比较。' });
    } else if (ips.length === 1) {
      items.push({ key: 'multiExit', ...W.multiExit, applicable: true, value: 1, explanation: `${input.exitIps.length} 个端点观察到相同出口地址。` });
    } else {
      items.push({ key: 'multiExit', ...W.multiExit, applicable: true, value: 0.5, explanation: `端点观察到 ${ips.length} 个不同出口。可能来自分流规则、负载均衡或多线路出口，不一定是异常。` });
    }
  }

  // DNS
  {
    const c = input.dnsResolverCountries;
    if (c === null || c.length === 0 || !input.exitCountry) {
      items.push({ key: 'dns', ...W.dns, applicable: false, value: null, explanation: c === null ? 'DNS 检测设施未配置或未执行。' : '未取得解析器或出口国家信息。' });
    } else {
      const same = c.every((x) => x === input.exitCountry);
      items.push({
        key: 'dns', ...W.dns, applicable: true, value: same ? 1 : 0.5,
        explanation: same ? '解析器所在国家与出口国家一致。' : '解析器所在国家与出口国家不同。公共 DNS 的任播节点或代理客户端的远端解析都可能造成此差异，不一定表示泄漏。',
      });
    }
  }

  // WebRTC
  {
    const w = input.webrtcPublicIps;
    if (w === null) {
      items.push({ key: 'webrtc', ...W.webrtc, applicable: false, value: null, explanation: 'WebRTC 检测未执行或浏览器不支持。' });
    } else if (w.length === 0) {
      items.push({ key: 'webrtc', ...W.webrtc, applicable: false, value: null, explanation: '浏览器未返回公网候选地址。这不能证明不存在泄漏，因此不计分。' });
    } else {
      const extra = uniq(w).filter((ip) => !input.exitIps.includes(ip));
      items.push({
        key: 'webrtc', ...W.webrtc, applicable: true, value: extra.length === 0 ? 1 : 0,
        explanation: extra.length === 0 ? 'WebRTC 公网候选地址与已观察到的出口一致。' : `WebRTC 暴露了 ${extra.length} 个未在 HTTP 出口中出现的公网地址。`,
      });
    }
  }

  // IPv4 / IPv6
  {
    const { ipv4, ipv6 } = input;
    if (ipv4 === undefined && ipv6 === undefined) {
      items.push({ key: 'ipFamilies', ...W.ipFamilies, applicable: false, value: null, explanation: 'IPv4/IPv6 独立探针未配置。' });
    } else if (!ipv4 || !ipv6) {
      items.push({ key: 'ipFamilies', ...W.ipFamilies, applicable: true, value: 1, explanation: '仅一种协议可用（单栈），不存在双栈出口差异。' });
    } else if (ipv4.country && ipv6.country && ipv4.country !== ipv6.country) {
      items.push({ key: 'ipFamilies', ...W.ipFamilies, applicable: true, value: 0.5, explanation: `IPv4 出口（${ipv4.country}）与 IPv6 出口（${ipv6.country}）国家不同。代理只接管 IPv4 时常见此情况。` });
    } else {
      items.push({ key: 'ipFamilies', ...W.ipFamilies, applicable: true, value: 1, explanation: 'IPv4 与 IPv6 出口所在国家一致。' });
    }
  }

  // 多库定位
  {
    const g = input.geoCountries.filter(Boolean);
    if (g.length < 2) {
      items.push({ key: 'geo', ...W.geo, applicable: false, value: null, explanation: '少于 2 个定位来源，无法比较。' });
    } else {
      const same = uniq(g).length === 1;
      items.push({
        key: 'geo', ...W.geo, applicable: true, value: same ? 1 : 0.5,
        explanation: same ? `${g.length} 个定位来源的国家一致（注意：部分数据库可能共享上游数据）。` : '不同定位数据库给出的国家不一致，常见于新分配或广播网段。',
      });
    }
  }

  const applicable = items.filter((i) => i.applicable);
  const coveredWeight = applicable.reduce((s, i) => s + i.weight, 0);
  const notes: string[] = [];
  let score: number | null = null;
  if (applicable.length >= 2 && coveredWeight >= MIN_CONSISTENCY_WEIGHT) {
    score = Math.round((applicable.reduce((s, i) => s + i.weight * (i.value ?? 0), 0) / coveredWeight) * 100);
  } else {
    notes.push(`可评分项目权重合计 ${coveredWeight}%，低于 ${MIN_CONSISTENCY_WEIGHT}% 或少于 2 项，不显示数值评分。`);
  }
  notes.push('浏览器时区与语言仅作为环境信息展示，不参与评分。');
  return { items, coveredWeight, score, notes };
}
