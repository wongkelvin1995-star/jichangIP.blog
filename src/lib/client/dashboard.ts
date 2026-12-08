/**
 * Airport IP Intelligence Laboratory — 检测仪表盘控制器。
 * 进度完全来自真实任务状态；取消检测会中止所有进行中的请求。
 */
import type { ClientConfig } from '../../data/site';
import { checkPublicIp, maskIp } from '../ip-validation';
import { computeConsistency, type ConsistencyResult } from '../scoring/consistency';
import { SCORING_VERSION, type ReputationResult } from '../scoring/reputation';
import { IP_TYPE_LABEL, STATUS_ICON, STATUS_LABEL, type CheckStatus, type IntelligenceResult } from '../types';
import { browserEnv, connectivityCheck, dnsCheck, fetchJson, latencyCheck, probe, TimeoutError, webrtcCheck, type ProbeResult } from './checks';
import { download, toJson, toPng, toText, type ReportData } from './report';
import { deriveIntelTasks, TASKS, type TaskId, type TaskState } from './tasks';

interface CurrentResp {
  ok: boolean;
  ip: string | null;
  family: 4 | 6 | null;
  isPublic: boolean;
  notPublicReason: string | null;
  observedAt: string;
  edge: { asn: number | null; asOrganization: string | null; country: string | null; region: string | null; city: string | null; colo: string | null } | null;
}
interface IntelResp {
  ok: boolean;
  intelligence?: IntelligenceResult;
  reputation?: ReputationResult;
  error?: { code: string; message: string };
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export function initDashboard(root: HTMLElement) {
  const cfg = JSON.parse(root.dataset.config ?? '{}') as ClientConfig;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;

  let mode: 'self' | 'manual' = 'self';
  let hideIp = false;
  let controller: AbortController | null = null;
  let running = false;
  let tasks: Record<TaskId, TaskState> = blankTasks();
  let current: CurrentResp | null = null;
  let intel: IntelligenceResult | null = null;
  let reputation: ReputationResult | null = null;
  let consistency: ConsistencyResult | null = null;
  let startedAt: string | null = null;
  let subjectIp: string | null = null;
  let v4: ProbeResult | null = null;
  let v6: ProbeResult | null = null;
  /** 情报接口请求失败（区别于“未检测”） */
  let intelFailed = false;

  function blankTasks(): Record<TaskId, TaskState> {
    const out = {} as Record<TaskId, TaskState>;
    for (const t of TASKS) out[t.id] = { status: 'pending' as CheckStatus, summary: '尚未开始', details: [] };
    return out;
  }

  const shownIp = (ip: string | null | undefined) => (!ip ? '—' : hideIp ? maskIp(ip) : ip);

  // ───────── 渲染 ─────────

  function statusChip(s: CheckStatus) {
    return `<span class="status st-${s}"><span class="ico" aria-hidden="true">${STATUS_ICON[s]}</span>${STATUS_LABEL[s]}</span>`;
  }

  function renderTasks() {
    const visible = TASKS;
    $('[data-tasks]').innerHTML = visible
      .map((t, i) => {
        const st = tasks[t.id];
        return `<article class="task" data-task="${t.id}">
          <div class="task-head"><span class="task-name"><span class="task-no">${String(i + 1).padStart(2, '0')}</span> ${esc(t.name)}</span>${statusChip(st.status)}</div>
          <div class="task-detail">${esc(st.summary)}</div>
          <details><summary>依据与限制</summary>${st.details.map((d) => `<div>· ${esc(d)}</div>`).join('')}<div style="margin-top:4px">限制：${esc(t.limitation)}</div></details>
        </article>`;
      })
      .join('');
    const done = TASKS.filter((t) => !['pending', 'running'].includes(tasks[t.id].status)).length;
    const active = TASKS.filter((t) => tasks[t.id].status === 'running').length;
    $<HTMLSpanElement>('[data-progress] > span').style.width = `${(done / TASKS.length) * 100}%`;
    $('[data-progress-text]').textContent = running ? `已完成 ${done}/${TASKS.length} 项，进行中 ${active} 项` : startedAt ? `已完成 ${done}/${TASKS.length} 项` : '尚未开始检测';
    renderFindings();
  }

  function setTask(id: TaskId, st: Partial<TaskState> & { status: CheckStatus }) {
    tasks[id] = { summary: '', details: [], ...st };
    renderTasks();
  }

  function ring(sel: string, score: number | null, caption: string, sub: string) {
    const el = $(sel);
    const arc = el.querySelector<SVGCircleElement>('.arc')!;
    const C = 2 * Math.PI * 52;
    arc.style.strokeDasharray = `${C}`;
    arc.style.strokeDashoffset = `${score === null ? C : C * (1 - score / 100)}`;
    arc.style.stroke = score === null ? '#94A3B8' : score >= 85 ? '#10B981' : score >= 70 ? '#B45309' : '#DC2626';
    el.querySelector('.num')!.textContent = score === null ? '—' : String(score);
    el.querySelector('.cap')!.textContent = caption;
    el.querySelector('.sub')!.textContent = sub;
  }

  function renderRings() {
    if (!reputation) ring('[data-ring-rep]', null, 'IP 信誉评分', mode === 'manual' || running ? '等待数据' : '未检测');
    else if (reputation.score === null) ring('[data-ring-rep]', null, 'IP 信誉评分：数据不足', `覆盖率 ${Math.round(reputation.coverage * 100)}%（需 ≥70%）`);
    else ring('[data-ring-rep]', reputation.score, `${reputation.provisional ? '暂定 · ' : ''}${reputation.grade?.label ?? ''}`, `覆盖率 ${Math.round(reputation.coverage * 100)}% · 区间 ${reputation.range.min}–${reputation.range.max}`);

    if (mode === 'manual') ring('[data-ring-env]', null, '环境一致性：不适用', '手动查询不检测访问者环境');
    else if (!consistency) ring('[data-ring-env]', null, '环境一致性评分', running ? '等待数据' : '未检测');
    else if (consistency.score === null) ring('[data-ring-env]', null, '环境一致性：数据不足', `可评分权重 ${consistency.coveredWeight}%`);
    else ring('[data-ring-env]', consistency.score, '环境一致性评分', `可评分权重 ${consistency.coveredWeight}%`);
  }

  function field(label: string, value: string, mono = false) {
    return `<div class="field"><div class="label">${esc(label)}</div><div class="${mono ? 'value' : 'value'}" style="${mono ? '' : 'font-family:inherit'}">${esc(value || '—')}</div></div>`;
  }

  function renderFields() {
    const i = intel;
    const g0 = i?.geo.find((g) => g.country) ?? (current?.edge && mode === 'self' ? { country: current.edge.country, region: current.edge.region, city: current.edge.city } : null);
    const cityEst = i?.geo.find((g) => g.city) ?? g0;
    const a = i?.signals.anonymity;
    const anonText = !a ? '—' : (['tor', 'vpn', 'proxy', 'relay'] as const).map((k) => `${k.toUpperCase()}:${a[k] === null ? '未覆盖' : a[k] ? '是' : '否'}`).join(' ');
    const ab = i?.signals.abuse;
    const bl = i?.signals.blacklist;
    const okSources = i?.providers.filter((p) => p.state === 'ok').length ?? 0;
    const ipv4 = mode === 'manual' ? (i?.subject.family === 4 ? i.subject.ip : null) : current?.family === 4 ? current.ip : v4?.ip ?? null;
    const ipv6 = mode === 'manual' ? (i?.subject.family === 6 ? i.subject.ip : null) : current?.family === 6 ? current.ip : v6?.ip ?? null;
    const asnNum = i?.asn.number ?? (mode === 'self' ? current?.edge?.asn : null) ?? null;
    const asnOrg = i?.asn.org ?? (mode === 'self' ? current?.edge?.asOrganization : null) ?? null;

    // 未检测显示“—”；情报接口请求失败显示“数据暂不可用”，绝不用占位数据代替
    const na = !i && intelFailed ? '数据暂不可用' : '';
    $('[data-big-ip]').textContent = shownIp(subjectIp);
    $('[data-subject-label]').textContent = mode === 'manual' ? '查询对象（手动输入的公网地址）' : '当前公网出口 IP（服务器观察）';
    $('[data-fields]').innerHTML = [
      field('公网 IPv4', shownIp(ipv4), true),
      field('公网 IPv6', shownIp(ipv6), true),
      field('国家及地区', [g0?.country, g0?.region].filter(Boolean).join(' · ')),
      field('城市（估计）', cityEst?.city ?? ''),
      field('ASN 编号', asnNum ? `AS${asnNum}` : '', true),
      field('网络运营商', asnOrg ?? ''),
      field('IP 网段', i?.rdap?.prefix ?? na, true),
      field('注册组织', i?.rdap?.org ?? i?.rdap?.name ?? na),
      field('IP 类型', i ? IP_TYPE_LABEL[i.ipType.value] : na),
      field('代理及匿名网络标记', !a && na ? na : anonText),
      field('历史滥用记录', ab ? `置信度 ${ab.confidence}% · ${ab.totalReports} 次举报` : i ? '未覆盖' : na),
      field('黑名单记录', bl ? (bl.listed.length ? `命中 ${bl.listed.join('、')}` : `未命中（${bl.checked.length} 个名单）`) : i ? '未覆盖' : na),
      field('IP 信誉评分', reputation ? (reputation.score === null ? '数据不足，不评分' : `${reputation.score}${reputation.provisional ? '（暂定）' : ''}`) : ''),
      field('环境一致性评分', mode === 'manual' ? '不适用' : consistency ? (consistency.score === null ? '数据不足' : String(consistency.score)) : ''),
      field('数据源覆盖率', reputation ? `${Math.round(reputation.coverage * 100)}%` : ''),
      field('检测时间', startedAt ? new Date(startedAt).toLocaleString('zh-CN', { hour12: false }) : ''),
      field('评分版本', `V${SCORING_VERSION}`),
      field('数据来源', i ? `${okSources} 个数据源返回结果` : current ? 'Cloudflare 边缘连接' : ''),
    ].join('');
  }

  function renderScoreDetail() {
    const el = $('[data-score-detail]');
    if (!reputation) {
      el.innerHTML = '<p class="muted">完成情报查询后，这里会列出每一项扣分、未覆盖的维度和可能的分数区间。</p>';
      return;
    }
    const r = reputation;
    el.innerHTML = `
      <div class="field-grid" style="margin-bottom:12px">
        ${field('已核实扣分', `${r.verifiedDeduction} 分`)}
        ${field('理论评分区间', `${r.range.min} – ${r.range.max}`)}
        ${field('数据源覆盖率', `${Math.round(r.coverage * 100)}%`)}
        ${field('评分模型版本', `V${r.version}`)}
      </div>
      <div class="table-wrap compact"><table>
        <thead><tr><th>风险维度</th><th>覆盖</th><th>扣分 / 上限</th></tr></thead>
        <tbody>${r.dimensions.map((d) => `<tr><td>${esc(d.label)}</td><td>${d.status === 'covered' ? '已覆盖' : d.status === 'partial' ? `部分（${d.coveredPoints}/${d.max}）` : '未覆盖'}</td><td class="mono">${d.verifiedDeduction} / ${d.max}</td></tr>`).join('')}</tbody>
      </table></div>
      <h4 style="margin:14px 0 6px;font-size:15px">扣分明细</h4>
      ${r.deductions.length ? `<ul style="margin:0;padding-left:1.2em;font-size:14px">${r.deductions.map((d) => `<li>${esc(d.reason)}：<span class="mono">${d.points > 0 ? '−' : '+'}${Math.abs(d.points)}</span></li>`).join('')}</ul>` : '<p style="font-size:14px;margin:0">已覆盖范围内没有扣分项。</p>'}
      ${r.notes.map((n) => `<p class="muted" style="font-size:13px;margin:8px 0 0">${esc(n)}</p>`).join('')}`;
  }

  function renderProviders() {
    const el = $('[data-providers]');
    if (!intel) {
      el.innerHTML = '<p class="muted" style="font-size:14px">开始检测后显示每个数据源的实际调用结果。</p>';
      return;
    }
    const map: Record<string, CheckStatus> = { ok: 'pass', not_configured: 'not_configured', timeout: 'timeout', error: 'unknown', rate_limited: 'unknown', skipped: 'unsupported' };
    el.innerHTML = `<ul style="list-style:none;padding:0;margin:0;display:grid;gap:8px">${intel.providers
      .map((p) => `<li style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:14px"><span><a href="${esc(p.docs)}" rel="noopener nofollow" target="_blank">${esc(p.name)}</a>${p.thirdParty ? ' <small>（第三方）</small>' : ''}<br><small>${esc(p.message)}${p.latencyMs !== null ? ` · ${p.latencyMs} ms` : ''}</small></span>${statusChip(map[p.state] ?? 'unknown')}</li>`)
      .join('')}</ul>`;
  }

  function renderFindings() {
    const passes = TASKS.filter((t) => tasks[t.id].status === 'pass');
    const issues = TASKS.filter((t) => ['hint', 'risk'].includes(tasks[t.id].status));
    const gaps = TASKS.filter((t) => ['unknown', 'timeout', 'not_configured', 'unsupported'].includes(tasks[t.id].status));
    const li = (t: (typeof TASKS)[number]) => `<li><b>${esc(t.name)}</b>：${esc(tasks[t.id].summary)}</li>`;
    $('[data-findings]').innerHTML = `
      <div class="panel"><h3 style="font-size:16px">✓ 检测通过（${passes.length}）</h3>${passes.length ? `<ul style="padding-left:1.1em;margin:0;font-size:14px">${passes.map(li).join('')}</ul>` : '<p class="muted" style="font-size:14px;margin:0">暂无</p>'}</div>
      <div class="panel"><h3 style="font-size:16px">! 提示与风险信号（${issues.length}）</h3>${issues.length ? `<ul style="padding-left:1.1em;margin:0;font-size:14px">${issues.map((t) => `<li>${statusChip(tasks[t.id].status)} <b>${esc(t.name)}</b>：${esc(tasks[t.id].summary)}<br><small>${esc(t.limitation)}</small></li>`).join('')}</ul>` : '<p class="muted" style="font-size:14px;margin:0">暂无</p>'}</div>
      <div class="panel"><h3 style="font-size:16px">? 未完成或无法判断（${gaps.length}）</h3>${gaps.length ? `<ul style="padding-left:1.1em;margin:0;font-size:14px">${gaps.map((t) => `<li>${statusChip(tasks[t.id].status)} <b>${esc(t.name)}</b>：${esc(tasks[t.id].summary)}</li>`).join('')}</ul>` : '<p class="muted" style="font-size:14px;margin:0">暂无</p>'}<p class="muted" style="font-size:12.5px;margin:8px 0 0">未知、超时、未配置都不计为通过。</p></div>`;
  }

  function renderAll() {
    renderTasks();
    renderRings();
    renderFields();
    renderScoreDetail();
    renderProviders();
    const exportable = !!startedAt && !running;
    root.querySelectorAll<HTMLButtonElement>('[data-export]').forEach((b) => (b.disabled = !exportable));
    $<HTMLButtonElement>('[data-start]').disabled = running;
    $<HTMLButtonElement>('[data-cancel]').disabled = !running;
    $<HTMLButtonElement>('[data-rerun]').disabled = running || !startedAt;
  }

  // ───────── 检测流程 ─────────

  function reset() {
    tasks = blankTasks();
    current = null;
    intel = null;
    reputation = null;
    consistency = null;
    subjectIp = null;
    v4 = null;
    v6 = null;
    intelFailed = false;
  }

  function errText(e: unknown) {
    return e instanceof TimeoutError ? '请求超时，数据暂不可用' : `数据暂不可用（请求失败：${(e as Error)?.message ?? e}）`;
  }

  async function runIntel(signal: AbortSignal, consent: boolean, manualIp?: string): Promise<void> {
    const ids = TASKS.filter((t) => t.intel).map((t) => t.id);
    if (!consent) {
      ids.forEach((id) => setTask(id, { status: 'unsupported', summary: '未勾选第三方查询授权，本项未执行', details: ['勾选授权后重新检测即可执行。'] }));
      // 无授权时仍可用 Cloudflare 边缘信息给出 ASN（本站自身数据，不发送给第三方）
      if (!manualIp && current?.edge?.asn) setTask('asn', { status: 'pass', summary: `AS${current.edge.asn} · ${current.edge.asOrganization ?? ''}`, details: ['来源：Cloudflare 边缘连接信息（未调用第三方）'] });
      return;
    }
    ids.forEach((id) => setTask(id, { status: 'running', summary: '正在查询数据源…' }));
    try {
      const { status, data } = manualIp
        ? await fetchJson<IntelResp>('/api/ip/lookup', { method: 'POST', body: { ip: manualIp, consent: true }, timeoutMs: 20000, signal })
        : await fetchJson<IntelResp>('/api/ip/intelligence?consent=1', { timeoutMs: 20000, signal });
      if (!data.ok || !data.intelligence || !data.reputation) {
        const st: CheckStatus = 'unknown';
        intelFailed = true;
        ids.forEach((id) => setTask(id, { status: st, summary: data.error?.message ?? `接口返回 ${status}`, details: [] }));
        return;
      }
      intel = data.intelligence;
      reputation = data.reputation;
      const derived = deriveIntelTasks(intel);
      for (const id of ids) if (derived[id]) tasks[id] = derived[id]!;
      renderAll();
    } catch (e) {
      const st: CheckStatus = e instanceof TimeoutError ? 'timeout' : 'unknown';
      if (!signal.aborted || e instanceof TimeoutError) intelFailed = true;
      ids.forEach((id) => setTask(id, { status: signal.aborted && !(e instanceof TimeoutError) ? 'unknown' : st, summary: signal.aborted && !(e instanceof TimeoutError) ? '已取消' : errText(e) }));
    }
  }

  async function runSelf(signal: AbortSignal, consent: boolean) {
    let webrtcPublic: string[] | null = null;
    // 1. 出口 IP（其他任务依赖它做比较）
    setTask('exit', { status: 'running', summary: '正在请求 /api/ip/current…' });
    try {
      const { data } = await fetchJson<CurrentResp>('/api/ip/current', { timeoutMs: 8000, signal });
      current = data;
      subjectIp = data.ip;
      if (!data.ip) setTask('exit', { status: 'unknown', summary: '服务器未能识别连接地址（本地开发环境常见）', details: [] });
      else if (!data.isPublic) setTask('exit', { status: 'unknown', summary: `观察到 ${data.ip}，但不是公网地址`, details: [data.notPublicReason ?? ''] });
      else setTask('exit', { status: 'pass', summary: `IPv${data.family} 出口，边缘节点 ${data.edge?.colo ?? '未知'}`, details: [`观察时间：${data.observedAt}`] });
    } catch (e) {
      setTask('exit', { status: e instanceof TimeoutError ? 'timeout' : 'unknown', summary: errText(e) });
    }
    renderFields();
    if (signal.aborted) return;

    const exitPublic = !!current?.isPublic;
    const jobs: Promise<unknown>[] = [];

    // 2. 公开情报
    if (exitPublic) jobs.push(runIntel(signal, consent));
    else TASKS.filter((t) => t.intel).forEach((t) => setTask(t.id, { status: 'unknown', summary: '没有可查询的公网出口地址', details: [] }));

    // 3. IPv4 / IPv6
    jobs.push((async () => {
      if (!cfg.ipv4ProbeUrl && !cfg.ipv6ProbeUrl) {
        setTask('ipfamily', { status: 'not_configured', summary: '未配置单栈探针主机名（PUBLIC_IPV4_PROBE_URL / PUBLIC_IPV6_PROBE_URL）', details: [`本次主连接使用 ${current?.family ? `IPv${current.family}` : '未知协议'}`] });
        return;
      }
      setTask('ipfamily', { status: 'running', summary: '正在请求单栈探针…' });
      [v4, v6] = await Promise.all([cfg.ipv4ProbeUrl ? probe(cfg.ipv4ProbeUrl, signal) : Promise.resolve(null), cfg.ipv6ProbeUrl ? probe(cfg.ipv6ProbeUrl, signal) : Promise.resolve(null)]);
      const d = [
        `IPv4：${v4 ? (v4.state === 'ok' ? shownIp(v4.ip) : v4.state === 'timeout' ? '超时' : '不可用') : '未配置'}${v4?.family === 6 ? '（探针返回了 IPv6，主机名不是单栈）' : ''}`,
        `IPv6：${v6 ? (v6.state === 'ok' ? shownIp(v6.ip) : v6.state === 'timeout' ? '超时' : '不可用') : '未配置'}${v6?.family === 4 ? '（探针返回了 IPv4，主机名不是单栈）' : ''}`,
      ];
      const mismatch = v4?.family === 6 || v6?.family === 4;
      const ok4 = v4?.state === 'ok';
      const ok6 = v6?.state === 'ok';
      if (mismatch) setTask('ipfamily', { status: 'unknown', summary: '探针主机名配置不是单栈，结果不可用于判断', details: d });
      else if (!ok4 && !ok6) setTask('ipfamily', { status: v4?.state === 'timeout' || v6?.state === 'timeout' ? 'timeout' : 'unknown', summary: '两个探针都没有返回结果', details: d });
      else if (ok4 && ok6 && v4!.country && v6!.country && v4!.country !== v6!.country) setTask('ipfamily', { status: 'hint', summary: `双栈出口国家不同（v4 ${v4!.country} / v6 ${v6!.country}）`, details: [...d, '代理只接管 IPv4 时常见此情况。'] });
      else setTask('ipfamily', { status: 'pass', summary: ok4 && ok6 ? '双栈可用' : ok4 ? '仅 IPv4 可用' : '仅 IPv6 可用', details: d });
    })());

    // 4. WebRTC（本地）
    jobs.push((async () => {
      setTask('webrtc', { status: 'running', summary: `正在通过 ${cfg.stunUrl} 收集候选地址…` });
      const w = await webrtcCheck(cfg.stunUrl, 6000, signal);
      webrtcPublic = w.supported ? w.publicIps : null;
      const d = w.candidates.map((c) => `${c.type} · ${c.kind === 'mdns' ? 'mDNS 隐藏地址' : c.kind === 'public' ? shownIp(c.address) : c.kind === 'private' ? '内网地址（不显示）' : c.address}`);
      if (!w.supported) setTask('webrtc', { status: 'unsupported', summary: '浏览器不支持或已禁用 WebRTC', details: [] });
      else if (w.error) setTask('webrtc', { status: 'unknown', summary: `WebRTC 执行失败：${w.error}`, details: d });
      else if (w.publicIps.length === 0) setTask('webrtc', { status: 'unknown', summary: '未返回公网候选地址（不能据此认定不存在泄漏）', details: d.length ? d : ['未收集到任何候选地址'] });
      else {
        const extra = w.publicIps.filter((ip) => ip !== current?.ip);
        setTask('webrtc', extra.length
          ? { status: 'risk', summary: `WebRTC 暴露了与 HTTP 出口不同的公网地址（${extra.length} 个）`, details: d }
          : { status: 'pass', summary: 'WebRTC 公网候选地址与出口一致', details: d });
      }
    })());

    // 5. 延迟
    jobs.push((async () => {
      setTask('latency', { status: 'running', summary: '正在采样…' });
      const l = await latencyCheck('/api/network/latency', 6, signal);
      if (l.median === null) setTask('latency', { status: 'unknown', summary: '没有成功的延迟样本', details: [`失败 ${l.failed} 次`] });
      else setTask('latency', {
        status: l.median > 600 ? 'hint' : 'pass',
        summary: `中位数 ${Math.round(l.median)} ms（${l.samples.length} 个样本）`,
        details: [`最小 ${Math.round(l.min!)} ms · 最大 ${Math.round(l.max!)} ms`, `首个请求（含连接建立）${l.warmup ? Math.round(l.warmup) : '—'} ms，不计入`, `失败 ${l.failed} 次`],
      });
    })());

    // 6. 浏览器环境（本地）
    {
      const b = browserEnv();
      const missing = b.features.filter((f) => !f.ok);
      setTask('browser', {
        status: missing.length ? 'hint' : 'pass',
        summary: `${b.language} · ${b.timeZone}（${b.utcOffset}）`,
        details: [`语言偏好：${b.languages.join(', ')}`, ...b.features.map((f) => `${f.name}：${f.ok ? '可用' : '不可用'}`), '时区与语言仅作参考，不参与评分。'],
      });
    }

    // 7. 服务连通性（会请求第三方网站，需要授权）
    jobs.push((async () => {
      if (!consent) {
        setTask('connectivity', { status: 'unsupported', summary: '未勾选授权（该项会从你的浏览器请求第三方网站）', details: [] });
        return;
      }
      setTask('connectivity', { status: 'running', summary: '正在请求公开端点…' });
      const items = await connectivityCheck(cfg.connectivity, signal);
      const ok = items.filter((i) => i.state === 'reachable');
      const d = items.map((i) => `${i.name}：${i.state === 'reachable' ? `可达（${i.ms} ms）` : i.state === 'timeout' ? '超时' : '不可达'}`);
      setTask('connectivity', {
        status: ok.length === items.length ? 'pass' : ok.length === 0 ? (items.every((i) => i.state === 'timeout') ? 'timeout' : 'hint') : 'hint',
        summary: `已完成指定端点连通性测试：${ok.length}/${items.length} 可达`,
        details: [...d, `测试时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`],
      });
    })());

    // 8. DNS
    let dnsCountries: string[] | null = null;
    jobs.push((async () => {
      if (!cfg.dnsProbeDomain) {
        setTask('dns', { status: 'not_configured', summary: 'DNS 检测设施尚未部署', details: ['需要自建权威 DNS 并配置 PUBLIC_DNS_PROBE_DOMAIN 与 DNS_PROBE_RESULTS_URL'] });
        return;
      }
      setTask('dns', { status: 'running', summary: '正在触发唯一域名解析…' });
      const r = await dnsCheck(cfg.dnsProbeDomain, signal);
      if (r.status === 'ok') {
        dnsCountries = r.resolvers.map((x) => x.country).filter((c): c is string => !!c);
        const exitC = intel?.geo.find((g) => g.country)?.country ?? current?.edge?.country ?? null;
        const diff = exitC ? dnsCountries.some((c) => c !== exitC) : false;
        setTask('dns', { status: diff ? 'hint' : 'pass', summary: `观察到 ${r.resolvers.length} 个解析器${diff ? '，所在国家与出口不同' : ''}`, details: [...r.resolvers.map((x) => `${shownIp(x.ip)} · ${x.country ?? '—'} · ${x.org ?? ''}`), '解析器位置不同不一定表示泄漏。'] });
      } else setTask('dns', { status: r.status === 'not_configured' ? 'not_configured' : r.status === 'timeout' ? 'timeout' : 'unknown', summary: r.message ?? (r.status === 'empty' ? '设施没有记录到解析请求' : '检测失败'), details: [] });
    })());

    // 9. 多出口一致性（等其他探针完成后对比）
    let exitObs: ProbeResult[] = [];
    jobs.push((async () => {
      if (cfg.exitProbeUrls.length === 0) {
        setTask('multiexit', { status: 'not_configured', summary: '只有 1 个受控端点，未配置额外出口探针（PUBLIC_EXIT_PROBE_URLS）', details: [] });
        return;
      }
      setTask('multiexit', { status: 'running', summary: `正在请求 ${cfg.exitProbeUrls.length} 个额外端点…` });
      exitObs = await Promise.all(cfg.exitProbeUrls.map((u) => probe(u, signal)));
      const ips = [current?.ip, ...exitObs.filter((o) => o.state === 'ok').map((o) => o.ip)].filter((x): x is string => !!x);
      const d = [`主端点：${shownIp(current?.ip)}`, ...exitObs.map((o) => `${new URL(o.url).host}：${o.state === 'ok' ? shownIp(o.ip) : o.state}`)];
      if (ips.length < 2) setTask('multiexit', { status: 'unknown', summary: '成功返回的端点不足 2 个', details: d });
      else if (new Set(ips).size === 1) setTask('multiexit', { status: 'pass', summary: `${ips.length} 个端点观察到相同出口`, details: d });
      else setTask('multiexit', { status: 'hint', summary: `端点之间观察到 ${new Set(ips).size} 个不同出口`, details: [...d, '可能来自分流规则或多线路出口，不一定异常。'] });
    })());

    await Promise.allSettled(jobs);
    if (signal.aborted) return;

    // 环境一致性
    const exitCountry = intel?.geo.find((g) => g.country)?.country ?? current?.edge?.country ?? null;
    consistency = computeConsistency({
      exitIps: [current?.ip, ...exitObs.filter((o) => o.state === 'ok').map((o) => o.ip)].filter((x): x is string => !!x),
      exitCountry,
      dnsResolverCountries: dnsCountries,
      webrtcPublicIps: webrtcPublic,
      ipv4: cfg.ipv4ProbeUrl ? (v4?.state === 'ok' && v4.family === 4 ? { ip: v4.ip!, country: v4.country } : null) : undefined,
      ipv6: cfg.ipv6ProbeUrl ? (v6?.state === 'ok' && v6.family === 6 ? { ip: v6.ip!, country: v6.country } : null) : undefined,
      geoCountries: (intel?.geo ?? (current?.edge?.country ? [{ country: current.edge.country }] : [])).map((g) => g.country).filter((c): c is string => !!c),
    });
  }

  async function runManual(signal: AbortSignal, consent: boolean, ip: string) {
    subjectIp = ip;
    TASKS.filter((t) => !t.intel).forEach((t) => setTask(t.id, { status: 'unsupported', summary: '手动查询模式只展示目标地址的公开情报，不检测访问者环境', details: [] }));
    await runIntel(signal, consent, ip);
    if (intel) subjectIp = intel.subject.ip;
  }

  async function start() {
    if (running) return;
    const consent = $<HTMLInputElement>('[data-consent]').checked;
    let manualIp: string | null = null;
    if (mode === 'manual') {
      const raw = $<HTMLInputElement>('[data-lookup-input]').value;
      const v = checkPublicIp(raw);
      const msg = $('[data-lookup-msg]');
      if (!v.ok) {
        msg.textContent = `无法查询：${v.message}`;
        msg.setAttribute('role', 'alert');
        return;
      }
      if (!consent) {
        msg.textContent = '手动查询需要把目标地址发送给第三方数据源，请先勾选授权。';
        return;
      }
      msg.textContent = '';
      manualIp = v.ip.normalized;
    }
    reset();
    running = true;
    startedAt = new Date().toISOString();
    controller = new AbortController();
    renderAll();
    try {
      if (mode === 'manual') await runManual(controller.signal, consent, manualIp!);
      else await runSelf(controller.signal, consent);
    } finally {
      if (controller.signal.aborted) {
        for (const t of TASKS) if (['running', 'pending'].includes(tasks[t.id].status)) tasks[t.id] = { status: 'unknown', summary: '检测已取消', details: [] };
      }
      running = false;
      controller = null;
      renderAll();
    }
  }

  // ───────── 报告 ─────────

  function buildReport(): ReportData {
    const r = reputation;
    return {
      brand: 'Airport IP｜机场 IP',
      domain: 'jichangip.blog',
      title: mode === 'manual' ? 'IP 公开情报查询报告' : '网络出口 IP 检测报告',
      generatedAt: startedAt ? new Date(startedAt).toLocaleString('zh-CN', { hour12: false }) : '',
      mode: mode === 'manual' ? '手动 IP 查询（仅目标地址公开情报）' : '真实网络检测（访问者本人连接）',
      scoringVersion: `V${SCORING_VERSION}`,
      simulated: false,
      subjectIp,
      summary: [
        { label: 'IP 信誉评分', value: !r ? '未取得' : r.score === null ? '数据不足，不评分' : `${r.score}${r.provisional ? `（暂定，区间 ${r.range.min}–${r.range.max}）` : ''} · ${r.grade?.label ?? ''}` },
        { label: '数据源覆盖率', value: r ? `${Math.round(r.coverage * 100)}%` : '—' },
        { label: '环境一致性评分', value: mode === 'manual' ? '不适用' : consistency?.score === null || !consistency ? '数据不足' : String(consistency.score) },
        { label: 'ASN', value: intel?.asn.number ? `AS${intel.asn.number} ${intel.asn.org ?? ''}` : current?.edge?.asn ? `AS${current.edge.asn} ${current.edge.asOrganization ?? ''}` : '—' },
        { label: 'IP 类型', value: intel ? IP_TYPE_LABEL[intel.ipType.value] : '—' },
      ],
      tasks: TASKS.map((t) => ({ name: t.name, status: STATUS_LABEL[tasks[t.id].status], summary: tasks[t.id].summary })),
      explanations: [
        ...(r?.deductions.map((d) => `${d.reason}（${d.points > 0 ? '−' : '+'}${Math.abs(d.points)}）`) ?? []),
        ...(r?.notes ?? []),
        ...(consistency?.items.filter((i) => i.applicable).map((i) => `${i.label}：${i.explanation}`) ?? []),
        '未知、超时、未配置的项目不计为通过；缺失数据不计为零风险。',
      ],
      sources: intel ? intel.providers.map((p) => `${p.name}：${p.state === 'ok' ? '已返回' : p.message}`) : ['Cloudflare 边缘连接信息'],
      disclaimer: 'IP 信誉只是网络环境评价的一部分，不代表账号安全、匿名安全或任何平台的访问结果。评分为本站研究模型（未经实测校准），方法见 jichangip.blog/methodology/。',
    };
  }

  const includeFull = () => $<HTMLInputElement>('[data-export-full]').checked;
  const stamp = () => (startedAt ?? new Date().toISOString()).slice(0, 19).replace(/[:T]/g, '-');

  root.addEventListener('click', async (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn || !root.contains(btn)) return;
    if (btn.matches('[data-start], [data-rerun]')) start();
    else if (btn.matches('[data-cancel]')) controller?.abort();
    else if (btn.matches('[data-mode]')) {
      if (running) return;
      mode = btn.dataset.mode as 'self' | 'manual';
      root.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
      $('[data-lookup]').hidden = mode !== 'manual';
      $<HTMLButtonElement>('[data-start]').textContent = mode === 'manual' ? '查询该 IP' : '开始检测';
      reset();
      startedAt = null;
      renderAll();
    } else if (btn.matches('[data-toggle-ip]')) {
      hideIp = !hideIp;
      btn.textContent = hideIp ? '显示 IP' : '隐藏 IP';
      btn.setAttribute('aria-pressed', String(hideIp));
      renderAll();
    } else if (btn.matches('[data-export="text"]')) {
      const text = toText(buildReport(), includeFull());
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = '已复制 ✓';
      } catch {
        download(`airport-ip-report-${stamp()}.txt`, text, 'text/plain');
        btn.textContent = '已下载文本';
      }
      setTimeout(() => (btn.textContent = '复制文字报告'), 2000);
    } else if (btn.matches('[data-export="json"]')) {
      download(`airport-ip-report-${stamp()}.json`, toJson(buildReport(), includeFull()));
    } else if (btn.matches('[data-export="png"]')) {
      btn.textContent = '生成中…';
      try {
        download(`airport-ip-report-${stamp()}.png`, await toPng(buildReport(), includeFull()));
      } finally {
        btn.textContent = '生成 PNG 报告';
      }
    } else if (btn.matches('[data-export="print"]')) {
      const wasHidden = hideIp;
      if (!includeFull()) { hideIp = true; renderAll(); }
      window.print();
      hideIp = wasHidden;
      renderAll();
    }
  });

  $<HTMLInputElement>('[data-lookup-input]').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') start();
  });

  renderAll();
  root.dataset.ready = 'true';
}
