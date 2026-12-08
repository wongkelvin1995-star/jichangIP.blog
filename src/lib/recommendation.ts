/**
 * 机场 IP 推荐（站长使用体验推荐）数据层。
 *
 * 数据来源：
 * - data/airport-editorial-*.json：从站长提供的机场 MD 中逐字摘录的价格（每条附 sourceLine，可核查）、
 *   品牌定位、推荐理由与编辑介绍（只依据 MD 内容）。
 * - src/content/airports、src/content/reports：导入器生成的品牌档案与站长实测记录。
 *
 * 规则：
 * - 推荐顺序严格使用 MD 中站长设置的序号（rank），不重新排序。
 * - 年付折月价 = 年付套餐实际总价 ÷ 12，保留两位小数；只是折算，不是可单独购买的月付价格。
 * - 品牌体验评分只在站长确认分值后显示；目前 MD 中没有任何评分，因此统一显示“待补充评分”。
 */
import type { CollectionEntry } from 'astro:content';
import part1 from '../../data/airport-editorial-01-10.json';
import part2 from '../../data/airport-editorial-11-20.json';

export interface PlanPrice {
  plan: string;
  traffic: string;
  price: number;
  period: string;
  sourceLine: string;
}
export interface AnnualPlan {
  plan: string;
  traffic: string;
  annualTotal: number;
  sourceLine: string;
}
export interface Editorial {
  slug: string;
  rank: number;
  positioning: string | null;
  reasons: string[];
  lowestPlan: PlanPrice | null;
  annualPlan: AnnualPlan | null;
  promoNote: string | null;
  intro: string;
  /** 站长确认的品牌体验评分（0–100）。MD 未提供时为 undefined。 */
  experienceScore?: number;
}

export const EDITORIAL: Editorial[] = ([...part1, ...part2] as Editorial[]).slice().sort((a, b) => a.rank - b.rank);

/** 年付折月价（字符串，两位小数）；无年付资料返回 null */
export function annualMonthly(e: Editorial): string | null {
  return e.annualPlan ? (e.annualPlan.annualTotal / 12).toFixed(2) : null;
}

export const fmtPrice = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''));

/** 品牌体验评分维度（权重合计 100） */
export const EXPERIENCE_DIMENSIONS = [
  { key: 'stability', label: '网络连接稳定性', weight: 25 },
  { key: 'speed', label: '网络速度与实际响应', weight: 20 },
  { key: 'regions', label: '节点地区与可选性', weight: 15 },
  { key: 'ip', label: 'IP 属性与现有检测证据', weight: 20 },
  { key: 'price', label: '套餐价格与性价比', weight: 10 },
  { key: 'client', label: '客户端及综合使用体验', weight: 10 },
] as const;

export type EvidenceLevel = 'tested' | 'official' | 'none';
export interface DimensionEvidence {
  key: (typeof EXPERIENCE_DIMENSIONS)[number]['key'];
  label: string;
  weight: number;
  level: EvidenceLevel;
  detail: string;
}

export const EVIDENCE_LABEL: Record<EvidenceLevel, string> = {
  tested: '有站长实测记录',
  official: '仅有品牌资料',
  none: '资料不足',
};

/** 每个评分维度目前有哪些证据（不打分，只说明证据来源） */
export function dimensionEvidence(
  brand: CollectionEntry<'airports'>,
  reports: CollectionEntry<'reports'>[],
  ed: Editorial | undefined,
): DimensionEvidence[] {
  const own = reports.filter((r) => r.data.brandSlug === brand.data.slug);
  const latency = own.filter((r) => r.data.kind === 'latency-snapshot');
  const speed = own.filter((r) => r.data.kind === 'speed-test' || r.data.kind === 'exit-ip-sample');
  const samples = own.filter((r) => r.data.kind === 'exit-ip-sample');
  const d = brand.data;
  const dims: Record<string, { level: EvidenceLevel; detail: string }> = {
    stability: latency.length
      ? { level: 'tested', detail: `${latency.length} 次节点延迟快照（${latency.map((r) => r.data.testDate).join('；')}）` }
      : { level: 'none', detail: '暂无站长延迟或稳定性记录' },
    speed: speed.length
      ? { level: 'tested', detail: `${speed.length} 条站长测速或出口测试记录` }
      : { level: 'official', detail: '只有品牌方提供的测速（官方声明）或暂无测速' },
    regions: d.regions ? { level: 'official', detail: d.regions } : { level: 'none', detail: '资料未列出节点地区' },
    ip: samples.length
      ? { level: 'tested', detail: `${samples.length} 个出口 IP 样本；未记录信誉评分` }
      : { level: d.brandIpClaim ? 'official' : 'none', detail: d.brandIpClaim ? `品牌声明：${d.brandIpClaim}` : '暂无出口 IP 样本' },
    price: ed?.lowestPlan ? { level: 'official', detail: '价格来自品牌公开套餐资料' } : { level: 'none', detail: '暂无价格资料' },
    client: d.platforms ? { level: 'official', detail: d.platforms } : { level: 'none', detail: '资料未列出客户端' },
  };
  return EXPERIENCE_DIMENSIONS.map((x) => ({ key: x.key, label: x.label, weight: x.weight, ...dims[x.key]! }));
}

/** 将编辑资料与品牌档案按 slug 合并，并校验排名与 MD 一致 */
export function mergeRecommendations(brands: CollectionEntry<'airports'>[]) {
  return EDITORIAL.map((ed) => {
    const brand = brands.find((b) => b.data.slug === ed.slug);
    if (!brand) throw new Error(`推荐资料中的 ${ed.slug} 在机场档案中不存在`);
    if (brand.data.listOrder !== ed.rank) throw new Error(`${ed.slug} 的排名 ${ed.rank} 与 MD 序号 ${brand.data.listOrder} 不一致`);
    return { ed, brand };
  });
}

/** 品牌文字标识（站长未提供 LOGO 文件时使用，不冒用品牌官方标志） */
export function monogram(name: string): string {
  const m = name.match(/^[A-Za-z0-9]+/);
  return m ? m[0].slice(0, 2).toUpperCase() : [...name][0] ?? '?';
}
