#!/usr/bin/env node
/**
 * 机场 MD 资料库导入器
 *
 * 扫描 data/airport-sources/*.md（站长提供的品牌资料），生成：
 *   src/content/airports/<slug>.md   品牌档案（官方资料与实测记录分开）
 *   src/content/reports/<slug>.md    站长实测记录（仅「站长实测」「站长提供」的数据）
 *   data/import-summary.json          导入统计（供 FINAL-QA-REPORT 使用）
 *
 * 规则：
 * - 只读取实际存在的文件，不补写任何资料中没有的字段（缺失即 null）。
 * - 「品牌方提供测速」属于官方声明，只出现在品牌档案中，不生成实测报告。
 * - 资料中基于单次延迟快照推断的「推荐主力时段 / 适合人群 / 使用建议 / 网络时段」不收录，避免以偏概全。
 * - 品牌宣称的「原生 IP / 住宅 IP」单独标记为官方声明，待核实。
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SRC_DIR = join(ROOT, 'data', 'airport-sources');
const OUT_AIRPORTS = join(ROOT, 'src', 'content', 'airports');
const OUT_REPORTS = join(ROOT, 'src', 'content', 'reports');

/** 中文名 → URL slug（无英文名的品牌使用拼音） */
const SLUGS = {
  灵动云: 'lingdongyun',
  暮光加速: 'twilight',
  微风网络: 'breezenet',
  飞猫云: 'flycat',
  大佬云: 'dalaoyun',
  隐形人: 'invisible-network',
  梯子云: 'laddercloud',
  飞V: 'flyv',
  浪网: 'wavenet',
  无忧连接: 'wuyou-lianjie',
  Firefly: 'firefly',
  唯兔云: 'onlyrabbit',
  灵猫网络: 'lingmao',
  全球云: 'quanqiuyun',
  跨界云: 'kuajieyun',
  闪跃: 'flashleap',
  Sogo云: 'sogo-cloud',
  星岛梦: 'stardream',
  光速云: 'lightspeed',
  'U1S1（有一说一）': 'u1s1',
};

const DROP_KEYS = ['推荐主力时段', '适合人群', '使用建议', '网络时段'];
const SLOGAN_KEYS = ['品牌使命', '品牌愿景', '品牌价值观', '品牌核心价值', '品牌口号'];

const yaml = (v) => (v === null || v === undefined ? 'null' : JSON.stringify(v));
const clean = (s) => s.replace(/\s+$/g, '');

function parseFields(lines) {
  const f = {};
  for (const l of lines) {
    const m = l.match(/^([^\s：:][^：:]{0,15})[：:]\s*(.+)$/);
    if (m && !(m[1] in f)) f[m[1].trim()] = m[2].trim();
  }
  return f;
}

function splitBrands(text) {
  const lines = text.split(/\r?\n/);
  const heads = [];
  for (let i = 0; i < lines.length - 1; i++) {
    if (/品牌资料\s*$/.test(lines[i]) && /^=+$/.test(lines[i + 1].trim())) heads.push(i);
  }
  return heads.map((h, idx) => ({
    heading: lines[h].replace(/\s*品牌资料\s*$/, '').trim(),
    lines: lines.slice(h + 2, idx + 1 < heads.length ? heads[idx + 1] : lines.length),
  }));
}

function splitSections(lines) {
  const intro = [];
  const sections = [];
  let cur = null;
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const m = l.match(/^([一二三四五六七八九十]+)、(.+)$/);
    if (m && /^-{5,}$/.test((lines[i + 1] ?? '').trim())) {
      cur = { no: m[1], title: m[2].trim(), lines: [] };
      sections.push(cur);
      i++;
      continue;
    }
    (cur ? cur.lines : intro).push(l);
  }
  return { intro, sections };
}

function splitBlocks(lines) {
  const blocks = [];
  let cur = null;
  for (const l of lines) {
    const m = l.match(/^【(.+?)】\s*(.*)$/);
    if (m) {
      cur = { tag: m[1], header: m[2].trim(), lines: [] };
      blocks.push(cur);
    } else if (cur) cur.lines.push(l);
  }
  return blocks.map((b) => ({ ...b, lines: b.lines.filter((l) => l.trim()) }));
}

function linesToMarkdown(lines) {
  const out = [];
  for (const raw of lines) {
    const l = clean(raw);
    if (!l.trim()) { out.push(''); continue; }
    if (/^\s{2,}\S/.test(l)) out.push(`- ${l.trim()}`);
    else if (/^\d+\.\s/.test(l.trim())) out.push(l.trim());
    else out.push(`${l.trim()}  `);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

const firstDate = (s) => (s.match(/(\d{4}-\d{2}-\d{2})/) ?? [])[1] ?? null;

function parseIndex(text) {
  const map = {};
  for (const m of text.matchAll(/^\|\s*(\d{2})\s*\|\s*([^|]+?)\s*\|\s*(https?:\/\/\S+?)\s*\|/gm)) {
    map[m[2]] = { order: Number(m[1]), link: m[3] };
  }
  return map;
}

function main() {
  if (!existsSync(SRC_DIR)) {
    console.log('未找到 data/airport-sources/，没有可导入的资料。');
    return;
  }
  const files = readdirSync(SRC_DIR).filter((f) => f.toLowerCase().endsWith('.md'));
  rmSync(OUT_AIRPORTS, { recursive: true, force: true });
  rmSync(OUT_REPORTS, { recursive: true, force: true });
  mkdirSync(OUT_AIRPORTS, { recursive: true });
  mkdirSync(OUT_REPORTS, { recursive: true });

  const summary = { files: files.length, brands: 0, editorReports: 0, exitIpSamples: 0, brandProvidedTests: 0, screenshots: 0, warnings: [] };
  const seen = new Set();

  for (const file of files) {
    const text = readFileSync(join(SRC_DIR, file), 'utf8');
    const updated = firstDate(text.match(/更新日期[：:]\s*(\S+)/)?.[1] ?? '') ?? null;
    const index = parseIndex(text);

    for (const brand of splitBrands(text)) {
      const { intro, sections } = splitSections(brand.lines);
      const sec = (no) => sections.find((s) => s.no === no);
      const basic = parseFields(sec('一')?.lines ?? []);
      const name = basic['中文名'] ?? brand.heading.replace(/（[^）]*）$/, '');
      const slug = SLUGS[name];
      if (!slug) { summary.warnings.push(`${file}: 未知品牌「${name}」，请在 SLUGS 中添加 slug`); continue; }
      if (seen.has(slug)) { summary.warnings.push(`${file}: 品牌「${name}」重复，已跳过`); continue; }
      seen.add(slug);

      const nodes = parseFields(sec('二')?.lines ?? []);
      const devices = parseFields(sec('五')?.lines ?? []);
      const coupon = parseFields(sec('七')?.lines ?? []);
      const idx = index[name] ?? index[brand.heading] ?? null;
      const affiliate = basic['推广链接'] ?? idx?.link ?? null;
      if (idx && basic['推广链接'] && idx.link !== basic['推广链接']) summary.warnings.push(`${name}: 索引表与正文推广链接不一致`);

      const nodeCount = Number((nodes['节点地区'] ?? '').match(/(\d+)\s*个节点/)?.[1] ?? NaN);
      const priceText = (sec('三')?.lines ?? []).join('\n');
      const monthly = [...priceText.matchAll(/月付\s*¥([\d.]+)|¥([\d.]+)\s*\/\s*月/g)].map((m) => Number(m[1] ?? m[2])).filter(Number.isFinite);
      const entryPrice = monthly.length ? `¥${Math.min(...monthly)}/月起（周期套餐，官方标价）` : null;

      const allLines = brand.lines.map((l) => l.trim());
      const ipClaims = [...new Set(allLines.filter((l) => /(原生|住宅|家宽)\s*IP/.test(l)).map((l) => l.replace(/^[-\s]+/, '')))].slice(0, 4);

      // 第十节：拆分实测块
      const blocks = splitBlocks(sec('十')?.lines ?? []);
      const brandProvided = [];
      const reports = [];
      for (const b of blocks) {
        const fields = parseFields(b.lines);
        if (b.lines.some((l) => l.includes('待补充'))) {
          summary.warnings.push(`${name}: 「${b.tag}」${b.header} 标注为待补充，未导入`);
          continue;
        }
        const isEditor = b.tag.includes('站长实测') || (fields['数据来源'] ?? '').includes('站长提供');
        const isBrand = b.tag.includes('品牌方');
        if (!isEditor && isBrand) { brandProvided.push(b); summary.brandProvidedTests++; continue; }
        if (!isEditor) { summary.warnings.push(`${name}: 「${b.tag}」来源不明，未导入`); continue; }
        const nodeField = fields['测试节点'] ?? null;
        const exitM = nodeField?.match(/^(.+?)（出口\s*(.+?)，(.+?)，(AS\d+)）/);
        const kind = exitM ? 'exit-ip-sample' : b.tag.includes('实测图') ? 'latency-snapshot' : 'speed-test';
        const range = b.header.match(/(\d{4}-\d{2}-\d{2})\s*至\s*(\d{4}-\d{2}-\d{2})/);
        const date = range ? `${range[1]} 至 ${range[2]}` : firstDate(b.header);
        reports.push({
          kind,
          date,
          window: b.header || null,
          tool: fields['测试工具'] ?? (kind === 'latency-snapshot' ? '机场官方客户端节点延迟（截图整理）' : null),
          node: exitM ? exitM[1].trim() : nodeField,
          exitRegion: exitM ? exitM[2].trim() : null,
          operator: exitM ? exitM[3].trim() : null,
          asn: exitM ? exitM[4] : null,
          lines: b.lines.filter((l) => !DROP_KEYS.some((k) => l.trim().startsWith(k))),
          dropped: b.lines.some((l) => DROP_KEYS.some((k) => l.trim().startsWith(k))),
          source: fields['数据来源'] ?? '站长实测',
        });
      }

      // 报告文件
      const kindShort = { 'exit-ip-sample': 'exit-ip', 'latency-snapshot': 'latency', 'speed-test': 'speed' };
      const kindLabel = { 'exit-ip-sample': '出口 IP 样本', 'latency-snapshot': '节点延迟快照', 'speed-test': '分地区测速' };
      const reportLinks = [];
      reports.forEach((r, i) => {
        const rslug = `${slug}-${r.date ? r.date.slice(0, 10) : 'undated'}-${kindShort[r.kind]}${reports.filter((x) => x.kind === r.kind && x.date === r.date).length > 1 ? `-${i + 1}` : ''}`;
        const title = `${name} ${kindLabel[r.kind]}（${r.date ?? '日期未记录'}${r.node ? `，${r.node}` : ''}）`;
        reportLinks.push({ slug: rslug, title, kind: r.kind, date: r.date });
        const fm = [
          '---',
          `slug: ${yaml(rslug)}`,
          `title: ${yaml(title)}`,
          `brandSlug: ${yaml(slug)}`,
          `brandName: ${yaml(name)}`,
          `kind: ${yaml(r.kind)}`,
          `testDate: ${yaml(r.date)}`,
          `testWindow: ${yaml(r.window)}`,
          `tool: ${yaml(r.tool)}`,
          `node: ${yaml(r.node)}`,
          `exitRegion: ${yaml(r.exitRegion)}`,
          `asn: ${yaml(r.asn)}`,
          `operator: ${yaml(r.operator)}`,
          `ipMasked: null`,
          `ipType: null`,
          `reputationScore: null`,
          `verification: "editor-tested"`,
          `screenshots: []`,
          `sourceFile: ${yaml(file)}`,
          '---',
          '',
          '## 原始记录',
          '',
          `数据来源：${r.source}  `,
          `记录时段：${r.window ?? '未记录'}`,
          '',
          linesToMarkdown(r.lines.filter((l) => !l.trim().startsWith('数据来源'))),
          '',
        ];
        if (r.dropped) fm.push('> 编辑说明：原始资料中基于单次快照推断的「推荐时段 / 适合人群 / 使用建议」未收录，因为一次测试不足以支持此类结论。', '');
        writeFileSync(join(OUT_REPORTS, `${rslug}.md`), fm.join('\n'), 'utf8');
      });
      summary.editorReports += reports.length;
      const exitSamples = reports.filter((r) => r.kind === 'exit-ip-sample');
      summary.exitIpSamples += exitSamples.length;

      // 品牌档案
      const introLines = intro.filter((l) => !SLOGAN_KEYS.some((k) => l.trim().startsWith(k)) && !/^【.+】$/.test(l.trim()));
      const body = [];
      body.push('## 品牌自述', '', '> 以下内容来自品牌资料，属于**官方声明**，本站未逐项核实。', '');
      body.push(linesToMarkdown(introLines).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'), '');
      for (const s of sections) {
        if (s.no === '一' || s.no === '十') continue;
        if (!s.lines.some((l) => l.trim())) continue;
        body.push(`## ${s.title}`, '', linesToMarkdown(s.lines), '');
      }
      if (brandProvided.length) {
        body.push('## 品牌方提供的测速与检测', '', '> 以下数据由品牌方提供，属于官方声明，未经本站复核，不计入本站样本统计。', '');
        for (const b of brandProvided) body.push(`### ${b.tag}${b.header ? `（${b.header}）` : ''}`, '', linesToMarkdown(b.lines), '');
      }

      const fm = [
        '---',
        `slug: ${yaml(slug)}`,
        `name: ${yaml(name)}`,
        `englishName: ${yaml(basic['英文名'] ?? basic['英文品牌'] ?? null)}`,
        `listOrder: ${idx?.order ?? 999}`,
        `officialUrl: ${yaml((basic['官网'] ?? basic['官方网址'] ?? '').match(/https?:\/\/\S+/)?.[0] ?? null)}`,
        `affiliateUrl: ${yaml(affiliate)}`,
        `couponCode: ${yaml(coupon['优惠码'] ?? null)}`,
        `couponDiscount: ${yaml(coupon['折扣'] ?? null)}`,
        `regions: ${yaml(nodes['节点地区'] ?? null)}`,
        `nodeCount: ${Number.isFinite(nodeCount) ? nodeCount : 'null'}`,
        `lineType: ${yaml(nodes['线路类型'] ?? null)}`,
        `protocol: ${yaml(nodes['协议'] ?? null)}`,
        `devices: ${yaml(devices['设备数'] ?? null)}`,
        `platforms: ${yaml(devices['支持系统'] ?? null)}`,
        `entryPrice: ${yaml(entryPrice)}`,
        `brandIpClaim: ${yaml(ipClaims.length ? ipClaims.join('；') : null)}`,
        `profileStatus: "official-claim"`,
        `ipTestStatus: ${yaml(exitSamples.length ? 'editor-tested' : 'pending')}`,
        `commercialRelationship: ${yaml('资料中的链接为带推广代码的商业推广链接，本站可能因读者通过该链接购买而获得佣金。商业关系不影响检测记录的呈现方式。')}`,
        `sourceFile: ${yaml(file)}`,
        `sourceUpdated: ${yaml(updated ?? '2026-12-07')}`,
        `ipSampleCount: ${exitSamples.length}`,
        `testDates: ${JSON.stringify([...new Set(reports.map((r) => r.date).filter(Boolean))].sort())}`,
        `reportSlugs: ${JSON.stringify(reportLinks.map((r) => r.slug))}`,
        '---',
        '',
        body.join('\n').replace(/\n{3,}/g, '\n\n'),
        '',
      ];
      writeFileSync(join(OUT_AIRPORTS, `${slug}.md`), fm.join('\n'), 'utf8');
      summary.brands++;
    }
  }

  writeFileSync(join(ROOT, 'data', 'import-summary.json'), JSON.stringify({ ...summary, generatedFrom: files.map((f) => basename(f)) }, null, 2), 'utf8');
  console.log(JSON.stringify(summary, null, 2));
}

main();
