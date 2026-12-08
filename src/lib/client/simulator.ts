/**
 * IP 纯净度模拟实验室：用与真实检测完全相同的评分函数计算，
 * 但所有输入来自用户选择，结果始终标记为“模拟数据，非真实检测”，不写入任何数据库。
 */
import { computeReputation, SCORING_VERSION, type ReputationResult } from '../scoring/reputation';
import type { ReputationSignals } from '../types';
import { download, toJson, toPng, type ReportData } from './report';

export interface SimState {
  exampleIp: string;
  abuse: 'none' | 'reports' | 'low' | 'mid' | 'high' | 'severe';
  tor: boolean;
  vpn: boolean;
  proxy: boolean;
  relay: boolean;
  network: 'residential' | 'mobile' | 'business' | 'hosting';
  blacklist: 0 | 1 | 2 | 3;
  src: { abuseipdb: boolean; privacy: boolean; torList: boolean; networkType: boolean; dnsbl: boolean };
}

export const DEFAULT_STATE: SimState = {
  exampleIp: '192.0.2.10',
  abuse: 'none',
  tor: false,
  vpn: false,
  proxy: false,
  relay: false,
  network: 'hosting',
  blacklist: 0,
  src: { abuseipdb: true, privacy: true, torList: true, networkType: true, dnsbl: true },
};

const ABUSE_LEVELS: Record<SimState['abuse'], { confidence: number; reports: number; label: string }> = {
  none: { confidence: 0, reports: 0, label: '无举报' },
  reports: { confidence: 0, reports: 3, label: '有举报但置信度 0%' },
  low: { confidence: 12, reports: 6, label: '低（置信度 12%）' },
  mid: { confidence: 38, reports: 25, label: '中（置信度 38%）' },
  high: { confidence: 62, reports: 80, label: '高（置信度 62%）' },
  severe: { confidence: 95, reports: 400, label: '严重（置信度 95%）' },
};

/** 把模拟条件转换成与真实检测相同结构的信号；未启用的数据源对应字段为 null（未覆盖） */
export function toSignals(s: SimState): ReputationSignals {
  const lists = ['示例名单 A', '示例名单 B', '示例名单 C'];
  return {
    abuse: s.src.abuseipdb ? { confidence: ABUSE_LEVELS[s.abuse].confidence, totalReports: ABUSE_LEVELS[s.abuse].reports, distinctUsers: Math.ceil(ABUSE_LEVELS[s.abuse].reports / 3), lastReportedAt: null } : null,
    anonymity: {
      tor: s.src.torList || s.src.privacy ? s.tor : null,
      vpn: s.src.privacy ? s.vpn : null,
      proxy: s.src.privacy ? s.proxy : null,
      relay: s.src.privacy ? s.relay : null,
    },
    hosting: s.src.networkType ? s.network === 'hosting' : null,
    blacklist: s.src.dnsbl ? { checked: lists, listed: lists.slice(0, s.blacklist) } : null,
  };
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function initSimulator(root: HTMLElement) {
  let state: SimState = structuredClone(DEFAULT_STATE);
  const saved: { A: { state: SimState; result: ReputationResult } | null; B: { state: SimState; result: ReputationResult } | null } = { A: null, B: null };
  const form = root.querySelector<HTMLFormElement>('form')!;
  form.addEventListener('submit', (e) => e.preventDefault());

  function readForm(): SimState {
    const fd = new FormData(form);
    return {
      exampleIp: String(fd.get('exampleIp') ?? '192.0.2.10'),
      abuse: (fd.get('abuse') as SimState['abuse']) ?? 'none',
      tor: fd.has('tor'),
      vpn: fd.has('vpn'),
      proxy: fd.has('proxy'),
      relay: fd.has('relay'),
      network: (fd.get('network') as SimState['network']) ?? 'hosting',
      blacklist: Number(fd.get('blacklist') ?? 0) as SimState['blacklist'],
      src: { abuseipdb: fd.has('src-abuseipdb'), privacy: fd.has('src-privacy'), torList: fd.has('src-torList'), networkType: fd.has('src-networkType'), dnsbl: fd.has('src-dnsbl') },
    };
  }

  function writeForm(s: SimState) {
    const set = (name: string, val: string | boolean) => {
      form.querySelectorAll<HTMLInputElement>(`[name="${name}"]`).forEach((el) => {
        if (el.type === 'radio') el.checked = el.value === val;
        else if (el.type === 'checkbox') el.checked = !!val;
        else el.value = String(val);
      });
    };
    set('exampleIp', s.exampleIp);
    set('abuse', s.abuse);
    set('tor', s.tor);
    set('vpn', s.vpn);
    set('proxy', s.proxy);
    set('relay', s.relay);
    set('network', s.network);
    set('blacklist', String(s.blacklist));
    for (const k of Object.keys(s.src) as (keyof SimState['src'])[]) set(`src-${k}`, s.src[k]);
  }

  function ringHtml(score: number | null) {
    const C = 2 * Math.PI * 52;
    const off = score === null ? C : C * (1 - score / 100);
    const color = score === null ? '#94A3B8' : score >= 85 ? '#16A34A' : score >= 70 ? '#D97706' : '#DC2626';
    return `<svg viewBox="0 0 120 120" width="150" height="150" role="img" aria-label="模拟评分 ${score ?? '数据不足'}"><circle cx="60" cy="60" r="52" fill="none" stroke="#E5E7EB" stroke-width="9"/><circle cx="60" cy="60" r="52" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" transform="rotate(-90 60 60)" style="stroke-dasharray:${C};stroke-dashoffset:${off};transition:stroke-dashoffset .6s"/><text x="60" y="66" text-anchor="middle" style="font:600 30px var(--mono);fill:#111827">${score ?? '—'}</text><text x="60" y="86" text-anchor="middle" style="font-size:11px;fill:#64748B">模拟 / 100</text></svg>`;
  }

  function render() {
    state = readForm();
    const r = computeReputation(toSignals(state));
    const out = root.querySelector('[data-result]')!;
    out.innerHTML = `
      <div style="display:flex;gap:20px;align-items:center;flex-wrap:wrap">
        <div>${ringHtml(r.score)}</div>
        <div style="flex:1;min-width:200px">
          <span class="tag sim">模拟数据，非真实检测</span>
          <p style="font-size:20px;font-weight:700;margin:8px 0 4px">${r.score === null ? '数据不足，不显示数值评分' : `${r.provisional ? '暂定 ' : ''}${r.score} 分 · ${esc(r.grade?.label)}`}</p>
          <p class="muted" style="margin:0;font-size:14px">数据源覆盖率 <b class="mono">${Math.round(r.coverage * 100)}%</b> · 可能区间 <b class="mono">${r.range.min}–${r.range.max}</b> · 已核实扣分 <b class="mono">${r.verifiedDeduction}</b></p>
          <p class="muted" style="margin:4px 0 0;font-size:13px">示例地址 <span class="mono">${esc(state.exampleIp)}</span>（IANA 文档地址）· 模型 V${SCORING_VERSION}</p>
        </div>
      </div>
      <div class="table-wrap compact" style="margin-top:16px"><table>
        <thead><tr><th>风险维度</th><th>覆盖情况</th><th>扣分 / 上限</th><th>最坏情况扣分</th></tr></thead>
        <tbody>${r.dimensions.map((d) => `<tr><td>${esc(d.label)}</td><td>${d.status === 'covered' ? '已覆盖' : d.status === 'partial' ? `部分覆盖（${d.coveredPoints}/${d.max}）` : '未覆盖'}</td><td class="mono">${d.verifiedDeduction} / ${d.max}</td><td class="mono">${d.worstCaseDeduction}</td></tr>`).join('')}</tbody>
      </table></div>
      <h3 style="font-size:17px;margin-top:18px">扣分原因</h3>
      ${r.deductions.length ? `<ul>${r.deductions.map((d) => `<li>${esc(d.reason)}：<span class="mono">${d.points > 0 ? '−' : '+'}${Math.abs(d.points)}</span></li>`).join('')}</ul>` : '<p>已覆盖范围内没有扣分项。</p>'}
      ${r.notes.map((n) => `<p class="muted" style="font-size:14px">${esc(n)}</p>`).join('')}`;
    renderCompare();
    return r;
  }

  function renderCompare() {
    const el = root.querySelector('[data-compare]')!;
    if (!saved.A && !saved.B) {
      el.innerHTML = '<p class="muted" style="font-size:14px">把当前条件保存为方案 A 或方案 B，即可并排比较两种模拟条件的评分差异。</p>';
      return;
    }
    const col = (k: 'A' | 'B') => saved[k];
    const row = (label: string, f: (x: { state: SimState; result: ReputationResult }) => string) =>
      `<tr><th scope="row">${label}</th><td>${col('A') ? f(col('A')!) : '—'}</td><td>${col('B') ? f(col('B')!) : '—'}</td></tr>`;
    el.innerHTML = `<div class="table-wrap compact"><table><thead><tr><th>项目</th><th>方案 A（模拟）</th><th>方案 B（模拟）</th></tr></thead><tbody>
      ${row('评分', (x) => (x.result.score === null ? '数据不足' : `${x.result.score}${x.result.provisional ? '（暂定）' : ''}`))}
      ${row('覆盖率', (x) => `${Math.round(x.result.coverage * 100)}%`)}
      ${row('可能区间', (x) => `${x.result.range.min}–${x.result.range.max}`)}
      ${row('滥用记录', (x) => ABUSE_LEVELS[x.state.abuse].label)}
      ${row('匿名网络标记', (x) => (['tor', 'vpn', 'proxy', 'relay'] as const).filter((k) => x.state[k]).join(', ') || '无')}
      ${row('网络类型', (x) => ({ residential: '住宅', mobile: '移动', business: '商业', hosting: '数据中心 / 托管' })[x.state.network])}
      ${row('黑名单命中', (x) => String(x.state.blacklist))}
    </tbody></table></div>`;
  }

  function report(): ReportData {
    const r = computeReputation(toSignals(state));
    return {
      brand: 'Airport IP｜机场 IP',
      domain: 'jichangip.blog',
      title: 'IP 信誉评分模拟报告（示例）',
      generatedAt: new Date().toLocaleString('zh-CN', { hour12: false }),
      mode: '评分模拟实验室（模拟数据，非真实检测）',
      scoringVersion: `V${SCORING_VERSION}`,
      simulated: true,
      subjectIp: state.exampleIp,
      summary: [
        { label: '模拟评分', value: r.score === null ? '数据不足，不评分' : `${r.score}${r.provisional ? '（暂定）' : ''} · ${r.grade?.label}` },
        { label: '数据源覆盖率', value: `${Math.round(r.coverage * 100)}%` },
        { label: '可能区间', value: `${r.range.min}–${r.range.max}` },
        { label: '滥用记录', value: ABUSE_LEVELS[state.abuse].label },
      ],
      tasks: r.dimensions.map((d) => ({ name: d.label, status: d.status === 'covered' ? '已覆盖' : d.status === 'partial' ? '部分覆盖' : '未覆盖', summary: `扣分 ${d.verifiedDeduction} / ${d.max}` })),
      explanations: [...r.deductions.map((d) => `${d.reason}（${d.points > 0 ? '−' : '+'}${Math.abs(d.points)}）`), ...r.notes],
      sources: ['全部为用户在模拟器中选择的假设条件，未调用任何数据源'],
      disclaimer: '本报告为模拟示例，不代表任何真实 IP、机场或检测结果，不得用于推荐、排名或品牌报告。',
    };
  }

  form.addEventListener('change', render);
  form.addEventListener('input', render);
  root.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'reset') {
      state = structuredClone(DEFAULT_STATE);
      writeForm(state);
      saved.A = saved.B = null;
      render();
    } else if (act === 'saveA' || act === 'saveB') {
      const r = render();
      saved[act === 'saveA' ? 'A' : 'B'] = { state: structuredClone(state), result: r };
      renderCompare();
    } else if (act === 'json') {
      download(`airport-ip-simulation-${Date.now()}.json`, toJson(report(), true));
    } else if (act === 'png') {
      download(`airport-ip-simulation-${Date.now()}.png`, await toPng(report(), true));
    }
  });

  writeForm(state);
  render();
  root.dataset.ready = 'true';
}
