/**
 * 机场 IP 原创 IP 信誉评分算法 V1.0
 *
 * IP信誉评分 = max(0, 100 - 已核实风险扣分)
 * 四个维度分组封顶：历史滥用 35、代理及匿名网络 30、托管网络 15、黑名单 20。
 * 缺失数据不计为零风险：未覆盖部分只影响「覆盖率」与「可能分数区间」。
 *
 * 本模型为本站初始研究设定，未经实测校准，不代表任何第三方平台的风险判断。
 */
import type { ReputationSignals } from '../types';

export const SCORING_VERSION = '1.0.0';
export const MIN_COVERAGE_FOR_SCORE = 0.7;

export type DimensionKey = 'abuse' | 'anonymity' | 'hosting' | 'blacklist';

export const DIMENSIONS: Record<DimensionKey, { label: string; max: number }> = {
  abuse: { label: '历史滥用信誉', max: 35 },
  anonymity: { label: '代理及匿名网络相关风险信号', max: 30 },
  hosting: { label: '托管网络相关风险信号', max: 15 },
  blacklist: { label: '黑名单风险记录', max: 20 },
};

/** 匿名网络子信号：覆盖率权重（合计 30）与命中时扣分 */
const ANON_SUB = {
  tor: { label: 'Tor 出口节点', coverage: 10, deduction: 30 },
  proxy: { label: '公开代理', coverage: 8, deduction: 20 },
  vpn: { label: 'VPN 服务', coverage: 8, deduction: 15 },
  relay: { label: '隐私中继（如 iCloud Private Relay）', coverage: 4, deduction: 5 },
} as const;
type AnonKey = keyof typeof ANON_SUB;

const BLACKLIST_PER_HIT = 10;
const HOSTING_DEDUCTION = 15;

export interface Deduction {
  dimension: DimensionKey;
  points: number;
  reason: string;
}

export interface GradeInfo {
  key: 'excellent' | 'good' | 'attention' | 'elevated' | 'strong';
  min: number;
  label: string;
}

export const GRADES: GradeInfo[] = [
  { key: 'excellent', min: 95, label: '已检查范围内风险信号很少' },
  { key: 'good', min: 85, label: '风险信号较少' },
  { key: 'attention', min: 70, label: '存在需要关注的信号' },
  { key: 'elevated', min: 50, label: '存在较多风险信号' },
  { key: 'strong', min: 0, label: '存在较强风险信号' },
];

export function gradeFor(score: number): GradeInfo {
  return GRADES.find((g) => score >= g.min) ?? GRADES[GRADES.length - 1]!;
}

export interface ReputationResult {
  version: string;
  /** 0–1 */
  coverage: number;
  coveredPoints: number;
  dimensions: Array<{
    key: DimensionKey;
    label: string;
    max: number;
    coveredPoints: number;
    verifiedDeduction: number;
    worstCaseDeduction: number;
    status: 'covered' | 'partial' | 'uncovered';
  }>;
  deductions: Deduction[];
  verifiedDeduction: number;
  /** null = 覆盖率不足，不显示正式数值评分 */
  score: number | null;
  provisional: boolean;
  range: { min: number; max: number };
  grade: GradeInfo | null;
  notes: string[];
}

function abuseDeduction(confidence: number, totalReports: number): { points: number; reason: string } {
  const c = Math.max(0, Math.min(100, Math.round(confidence)));
  if (c >= 75) return { points: 35, reason: `滥用置信度 ${c}%（≥75）` };
  if (c >= 50) return { points: 25, reason: `滥用置信度 ${c}%（50–74）` };
  if (c >= 25) return { points: 15, reason: `滥用置信度 ${c}%（25–49）` };
  if (c >= 1) return { points: 8, reason: `滥用置信度 ${c}%（1–24）` };
  if (totalReports > 0) return { points: 3, reason: `置信度为 0，但统计期内有 ${totalReports} 次举报记录` };
  return { points: 0, reason: '统计期内无滥用举报记录' };
}

export function computeReputation(signals: ReputationSignals): ReputationResult {
  const deductions: Deduction[] = [];
  const notes: string[] = [];
  const dims: ReputationResult['dimensions'] = [];

  // ── 1. 历史滥用 ──
  {
    const max = DIMENSIONS.abuse.max;
    if (signals.abuse) {
      const d = abuseDeduction(signals.abuse.confidence, signals.abuse.totalReports);
      if (d.points > 0) deductions.push({ dimension: 'abuse', points: d.points, reason: d.reason });
      dims.push({ key: 'abuse', label: DIMENSIONS.abuse.label, max, coveredPoints: max, verifiedDeduction: d.points, worstCaseDeduction: d.points, status: 'covered' });
    } else {
      dims.push({ key: 'abuse', label: DIMENSIONS.abuse.label, max, coveredPoints: 0, verifiedDeduction: 0, worstCaseDeduction: max, status: 'uncovered' });
    }
  }

  // ── 2. 代理及匿名网络（同类去重、分组封顶 30） ──
  {
    const max = DIMENSIONS.anonymity.max;
    let covered = 0;
    let flaggedSum = 0;
    let uncoveredSum = 0;
    for (const key of Object.keys(ANON_SUB) as AnonKey[]) {
      const sub = ANON_SUB[key];
      const v = signals.anonymity[key];
      if (v === null) {
        uncoveredSum += sub.deduction;
        continue;
      }
      covered += sub.coverage;
      if (v) {
        flaggedSum += sub.deduction;
        deductions.push({ dimension: 'anonymity', points: sub.deduction, reason: `数据源标记为${sub.label}` });
      }
    }
    const verified = Math.min(max, flaggedSum);
    // 同组封顶：若原始合计超过上限，把超出部分作为负向修正列出，保证扣分明细可加总
    if (flaggedSum > max) {
      deductions.push({ dimension: 'anonymity', points: max - flaggedSum, reason: `同组信号去重封顶（本组最多扣 ${max} 分）` });
    }
    const worst = Math.min(max, flaggedSum + uncoveredSum);
    dims.push({
      key: 'anonymity',
      label: DIMENSIONS.anonymity.label,
      max,
      coveredPoints: covered,
      verifiedDeduction: verified,
      worstCaseDeduction: worst,
      status: covered === max ? 'covered' : covered === 0 ? 'uncovered' : 'partial',
    });
    if (signals.anonymity.tor === true || signals.anonymity.vpn === true || signals.anonymity.proxy === true) {
      notes.push('匿名网络标记说明该地址被数据库归类为相关服务出口，不等同于欺诈或恶意行为。');
    }
  }

  // ── 3. 托管网络 ──
  {
    const max = DIMENSIONS.hosting.max;
    if (signals.hosting === null) {
      dims.push({ key: 'hosting', label: DIMENSIONS.hosting.label, max, coveredPoints: 0, verifiedDeduction: 0, worstCaseDeduction: HOSTING_DEDUCTION, status: 'uncovered' });
    } else {
      const pts = signals.hosting ? HOSTING_DEDUCTION : 0;
      if (pts) {
        deductions.push({ dimension: 'hosting', points: pts, reason: '数据源将该地址归类为数据中心 / 托管网络' });
        notes.push('托管网络本身不代表恶意，但部分平台会对此类地址采取更严格的验证策略。');
      }
      dims.push({ key: 'hosting', label: DIMENSIONS.hosting.label, max, coveredPoints: max, verifiedDeduction: pts, worstCaseDeduction: pts, status: 'covered' });
    }
  }

  // ── 4. 黑名单（按名单去重，封顶 20） ──
  {
    const max = DIMENSIONS.blacklist.max;
    const bl = signals.blacklist;
    if (!bl || bl.checked.length === 0) {
      dims.push({ key: 'blacklist', label: DIMENSIONS.blacklist.label, max, coveredPoints: 0, verifiedDeduction: 0, worstCaseDeduction: max, status: 'uncovered' });
    } else {
      const listed = [...new Set(bl.listed)];
      const raw = listed.length * BLACKLIST_PER_HIT;
      for (const name of listed) deductions.push({ dimension: 'blacklist', points: BLACKLIST_PER_HIT, reason: `命中黑名单：${name}` });
      if (raw > max) deductions.push({ dimension: 'blacklist', points: max - raw, reason: `同组信号去重封顶（本组最多扣 ${max} 分）` });
      const verified = Math.min(max, raw);
      dims.push({ key: 'blacklist', label: DIMENSIONS.blacklist.label, max, coveredPoints: max, verifiedDeduction: verified, worstCaseDeduction: verified, status: 'covered' });
    }
  }

  const coveredPoints = dims.reduce((s, d) => s + d.coveredPoints, 0);
  const coverage = coveredPoints / 100;
  const verifiedDeduction = dims.reduce((s, d) => s + d.verifiedDeduction, 0);
  const worstDeduction = dims.reduce((s, d) => s + d.worstCaseDeduction, 0);
  const max = Math.max(0, 100 - verifiedDeduction);
  const min = Math.max(0, 100 - worstDeduction);

  let score: number | null = null;
  let provisional = false;
  if (coverage >= MIN_COVERAGE_FOR_SCORE) {
    score = max;
    provisional = coverage < 1;
    if (provisional) notes.push(`数据覆盖率 ${Math.round(coverage * 100)}%：显示的是已知证据下的暂定评分，未覆盖维度可能使实际分数落在 ${min}–${max} 之间。`);
  } else {
    notes.push(`数据覆盖率 ${Math.round(coverage * 100)}%，低于 ${MIN_COVERAGE_FOR_SCORE * 100}%，不显示正式数值评分。`);
  }

  return {
    version: SCORING_VERSION,
    coverage,
    coveredPoints,
    dimensions: dims,
    deductions,
    verifiedDeduction,
    score,
    provisional,
    range: { min, max },
    grade: score === null ? null : gradeFor(score),
    notes,
  };
}
