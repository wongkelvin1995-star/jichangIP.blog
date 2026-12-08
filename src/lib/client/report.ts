/**
 * 检测报告导出：文字、JSON、PNG（Canvas 绘制）、打印 / PDF。
 * 默认对 IP 脱敏；报告始终包含品牌、域名、检测日期、模式、评分版本、覆盖率、风险解释和数据来源。
 */
import { maskIp } from '../ip-validation';

export interface ReportLine {
  label: string;
  value: string;
}

export interface ReportData {
  brand: string;
  domain: string;
  title: string;
  generatedAt: string;
  mode: string;
  scoringVersion: string;
  simulated: boolean;
  subjectIp: string | null;
  summary: ReportLine[];
  tasks: { name: string; status: string; summary: string }[];
  explanations: string[];
  sources: string[];
  disclaimer: string;
}

export function displayIp(ip: string | null, full: boolean): string {
  if (!ip) return '—';
  return full ? ip : maskIp(ip);
}

export function toText(r: ReportData, fullIp: boolean): string {
  const lines = [
    `${r.brand}`,
    r.domain,
    r.simulated ? '【模拟数据，非真实检测】' : '',
    r.title,
    `检测日期：${r.generatedAt}`,
    `检测模式：${r.mode}`,
    `评分版本：${r.scoringVersion}`,
    `检测对象：${displayIp(r.subjectIp, fullIp)}`,
    '',
    '— 摘要 —',
    ...r.summary.map((s) => `${s.label}：${s.value}`),
    '',
    '— 检测项目 —',
    ...r.tasks.map((t) => `[${t.status}] ${t.name}：${t.summary}`),
    '',
    '— 风险解释 —',
    ...r.explanations.map((e) => `· ${e}`),
    '',
    '— 数据来源 —',
    ...r.sources.map((s) => `· ${s}`),
    '',
    r.disclaimer,
  ];
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n');
}

export function toJson(r: ReportData, fullIp: boolean): string {
  return JSON.stringify({ ...r, subjectIp: displayIp(r.subjectIp, fullIp), ipMasked: !fullIp }, null, 2);
}

export function download(filename: string, content: Blob | string, type = 'application/json') {
  const blob = typeof content === 'string' ? new Blob([content], { type: `${type};charset=utf-8` }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const FONT = '"Noto Sans SC","Source Han Sans SC","PingFang SC","Microsoft YaHei",system-ui,sans-serif';
const MONO = '"JetBrains Mono",Consolas,monospace';

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const ch of text) {
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line) {
      out.push(line);
      line = ch;
    } else line = test;
  }
  if (line) out.push(line);
  return out.length ? out : [''];
}

export async function toPng(r: ReportData, fullIp: boolean): Promise<Blob> {
  const W = 1080;
  const pad = 56;
  const inner = W - pad * 2;
  const scratch = document.createElement('canvas').getContext('2d')!;

  type Row = { text: string; font: string; color: string; gap: number; lh: number };
  const rows: Row[] = [];
  const add = (text: string, size: number, color = '#111827', weight = 400, gap = 0, mono = false) => {
    const font = `${weight} ${size}px ${mono ? MONO : FONT}`;
    scratch.font = font;
    wrap(scratch, text, inner).forEach((t, i) => rows.push({ text: t, font, color, gap: i === 0 ? gap : 0, lh: Math.round(size * 1.6) }));
  };

  add(r.title, 30, '#111827', 700, 0);
  if (r.simulated) add('模拟数据，非真实检测 — 不代表任何真实地址或机场', 20, '#c2410c', 700, 10);
  add(`检测日期 ${r.generatedAt} · 模式 ${r.mode} · 评分版本 ${r.scoringVersion}`, 17, '#64748b', 400, 8);
  add(`检测对象 ${displayIp(r.subjectIp, fullIp)}`, 20, '#065f46', 600, 14, true);
  add('摘要', 21, '#111827', 700, 24);
  r.summary.forEach((s) => add(`${s.label}：${s.value}`, 18, '#1f2937', 400, 4));
  add('检测项目', 21, '#111827', 700, 24);
  r.tasks.forEach((t) => add(`[${t.status}] ${t.name}：${t.summary}`, 17, '#1f2937', 400, 4));
  add('风险解释', 21, '#111827', 700, 24);
  r.explanations.forEach((e) => add(`· ${e}`, 16, '#334155', 400, 4));
  add('数据来源', 21, '#111827', 700, 24);
  r.sources.forEach((s) => add(`· ${s}`, 15, '#334155', 400, 2));
  add(r.disclaimer, 14, '#64748b', 400, 24);

  const header = 110;
  const body = rows.reduce((s, row) => s + row.lh + row.gap, 0);
  const H = header + pad + body + pad;
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#071A17';
  ctx.fillRect(0, 0, W, header);
  ctx.fillStyle = '#32E6B4';
  ctx.fillRect(0, header - 4, W, 4);
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ECFDF5';
  ctx.font = `700 30px ${FONT}`;
  ctx.fillText(r.brand, pad, 26);
  ctx.fillStyle = '#32E6B4';
  ctx.font = `500 18px ${MONO}`;
  ctx.fillText(r.domain, pad, 68);

  let y = header + pad;
  for (const row of rows) {
    y += row.gap;
    ctx.font = row.font;
    ctx.fillStyle = row.color;
    ctx.fillText(row.text, pad, y);
    y += row.lh;
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 生成失败'))), 'image/png'));
}
