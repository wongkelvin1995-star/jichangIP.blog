/** 机场档案的推荐资格与资料时效规则（编辑规则 V1.0） */
import type { CollectionEntry } from 'astro:content';

export const RULES = {
  minExitSamples: 3,
  minTestDates: 2,
  /** 超过此天数的实测样本视为过期，降级展示 */
  staleDays: 90,
};

export const VERIFICATION_LABEL: Record<string, string> = {
  'editor-tested': '编辑实测',
  'official-verified': '官方资料已核实',
  'official-claim': '官方声明',
  'user-submitted': '用户提交',
  'third-party': '第三方公开资料',
  pending: '待核实',
  expired: '资料已过期',
  conflict: '存在资料冲突',
};

export const KIND_LABEL: Record<string, string> = {
  'exit-ip-sample': '出口 IP 样本',
  'latency-snapshot': '节点延迟快照',
  'speed-test': '分地区测速',
};

export function isStale(dateLabel: string | null, now = new Date()): boolean {
  if (!dateLabel) return true;
  const last = dateLabel.match(/\d{4}-\d{2}-\d{2}/g)?.pop();
  if (!last) return true;
  return (now.getTime() - new Date(`${last}T00:00:00Z`).getTime()) / 86400000 > RULES.staleDays;
}

export interface Eligibility {
  eligible: boolean;
  checks: { label: string; ok: boolean; detail: string }[];
}

export function eligibility(brand: CollectionEntry<'airports'>, reports: CollectionEntry<'reports'>[]): Eligibility {
  const samples = reports.filter((r) => r.data.brandSlug === brand.data.slug && r.data.kind === 'exit-ip-sample');
  const fresh = samples.filter((s) => !isStale(s.data.testDate));
  const distinctExits = new Set(fresh.map((s) => `${s.data.node}|${s.data.asn}|${s.data.exitRegion}`));
  const dates = new Set(fresh.map((s) => s.data.testDate));
  const scored = fresh.filter((s) => s.data.reputationScore !== null);
  const checks = [
    { label: `至少 ${RULES.minExitSamples} 个可区分的出口 IP 样本`, ok: distinctExits.size >= RULES.minExitSamples, detail: `当前 ${distinctExits.size} 个（未过期）` },
    { label: `至少覆盖 ${RULES.minTestDates} 个检测日期`, ok: dates.size >= RULES.minTestDates, detail: `当前 ${dates.size} 个` },
    { label: '评分数据源与测试范围可核查', ok: fresh.length > 0 && scored.length === fresh.length, detail: scored.length ? `${scored.length} 个样本有信誉评分记录` : '样本尚未记录 IP 信誉评分及其来源' },
    { label: '公开样本数量与测试时间', ok: fresh.length > 0, detail: fresh.length ? '已公开' : '暂无样本' },
    { label: '公开商业关系', ok: !!brand.data.commercialRelationship, detail: '已在档案中披露' },
  ];
  return { eligible: checks.every((c) => c.ok), checks };
}
