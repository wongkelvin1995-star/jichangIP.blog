#!/usr/bin/env node
/**
 * 构建产物 SEO 审计：npm run build 之后运行（npm run audit:seo）。
 * 检查 dist/ 下所有 HTML：
 *  - title / description / H1 / canonical 存在且全站唯一
 *  - canonical 为 https://jichangip.blog + 自身路径（带结尾斜杠）
 *  - 标题与 H1 不含年份（常青内容）
 *  - JSON-LD 可解析，且不含 Review / AggregateRating
 *  - 站内链接全部指向存在的页面或文件
 *  - sitemap.xml 中的 URL 全部存在、不含 noindex 页面、lastmod 合法
 *  - robots.txt 与规范完全一致
 *  - 禁用承诺用语（100%防封号、永久解锁 等）
 *  - 关键词堆砌（单页“机场 IP”出现密度）
 *  - html lang=zh-CN、图片 alt、标题层级跳级（警告）
 *  - FAQPage 结构化数据与可见正文一致；首页 FAQ 为 30 个
 *  - 推广链接带 rel=sponsored；没有孤立页面（每个可索引页面至少有一个站内入链）
 * 有 error 时以退出码 1 结束。
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(ROOT, 'dist');
const SITE = 'https://jichangip.blog';

const errors = [];
const warnings = [];
const err = (page, msg) => errors.push(`${page}  ${msg}`);
const warn = (page, msg) => warnings.push(`${page}  ${msg}`);

if (!existsSync(DIST)) {
  console.error('dist/ 不存在，请先运行 npm run build');
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const files = walk(DIST);
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const fileSet = new Set(files.map((f) => '/' + relative(DIST, f).split(sep).join('/')));

/** 站内路径是否存在 */
function resolves(path) {
  const clean = decodeURIComponent(path.split('#')[0].split('?')[0]);
  if (clean === '' ) return true;
  if (fileSet.has(clean)) return true;
  if (clean.endsWith('/') && fileSet.has(clean + 'index.html')) return true;
  return false;
}

const decode = (s) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decode(m[2] ?? m[3] ?? m[4] ?? '') : null;
};
const strip = (html) => decode(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

const BANNED = [/100%\s*防封/, /永久解锁/, /绝对安全/, /保证不封/, /永不封号/, /100%\s*解锁/, /百分百解锁/];
const YEAR = /(19|20)\d{2}\s*年?/;

const titles = new Map();
const descs = new Map();
const h1s = new Map();
const noindexPaths = new Set();
let pages = 0;
let faqHome = null;
const inbound = new Set();

for (const file of htmlFiles) {
  const rel = '/' + relative(DIST, file).split(sep).join('/');
  const path = rel.endsWith('/index.html') ? rel.slice(0, -'index.html'.length) : rel;
  const html = readFileSync(file, 'utf8');
  const is404 = path === '/404.html' || path === '/404/';
  // 检测报告是带日期的测试记录：标题里的日期是事实，不是年份关键词
  const datedRecord = path.startsWith('/airport-ip/reports/') && path !== '/airport-ip/reports/';
  pages++;

  const robotsMeta = html.match(/<meta[^>]+name=["']robots["'][^>]*>/i);
  const noindex = robotsMeta ? /noindex/i.test(attr(robotsMeta[0], 'content') ?? '') : false;
  if (noindex) noindexPaths.add(path);

  // title
  const title = decode(html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? '');
  if (!title) err(path, '缺少 <title>');
  else {
    if (!noindex && !is404) titles.set(title, [...(titles.get(title) ?? []), path]);
    if (YEAR.test(title) && !datedRecord) err(path, `标题含年份：${title}`);
    if ([...title].length > 60) warn(path, `标题偏长（${[...title].length} 字）`);
  }

  // description
  const descTag = html.match(/<meta[^>]+name=["']description["'][^>]*>/i);
  const desc = descTag ? attr(descTag[0], 'content') ?? '' : '';
  if (!desc) err(path, '缺少 meta description');
  else {
    if (!noindex && !is404) descs.set(desc, [...(descs.get(desc) ?? []), path]);
    const n = [...desc].length;
    if (n < 40 || n > 160) warn(path, `description 长度 ${n}`);
  }

  // H1
  const h1All = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => strip(m[1]));
  if (h1All.length !== 1) err(path, `H1 数量为 ${h1All.length}`);
  if (h1All[0]) {
    if (!noindex && !is404) h1s.set(h1All[0], [...(h1s.get(h1All[0]) ?? []), path]);
    if (YEAR.test(h1All[0]) && !datedRecord) err(path, `H1 含年份：${h1All[0]}`);
  }

  // canonical
  const canTag = html.match(/<link[^>]+rel=["']canonical["'][^>]*>/i);
  const canonical = canTag ? attr(canTag[0], 'href') : null;
  if (!is404) {
    if (!canonical) err(path, '缺少 canonical');
    else if (canonical !== SITE + path) err(path, `canonical 不匹配：${canonical}`);
  }

  // OG
  for (const prop of ['og:title', 'og:description', 'og:url', 'og:image']) {
    if (!new RegExp(`property=["']${prop}["']`).test(html)) err(path, `缺少 ${prop}`);
  }
  const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]*>/i);
  if (ogImg) {
    const u = attr(ogImg[0], 'content') ?? '';
    if (u.startsWith(SITE) && !resolves(u.slice(SITE.length))) err(path, `og:image 文件不存在：${u}`);
  }
  if (!/name=["']twitter:card["']/.test(html)) err(path, '缺少 twitter:card');

  // JSON-LD
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(m[1]);
      const s = JSON.stringify(data);
      if (/"@type":"(Review|AggregateRating)"/.test(s) || /"(review|aggregateRating)":/.test(s)) err(path, 'JSON-LD 含 Review / AggregateRating');
    } catch (e) {
      err(path, `JSON-LD 解析失败：${e.message}`);
    }
  }

  // lang / 图片 ALT / 标题层级
  if (!/<html[^>]+lang=["']zh-CN["']/i.test(html)) err(path, 'html lang 不是 zh-CN');
  for (const m of html.matchAll(/<img\s[^>]*>/gi)) if (attr(m[0], 'alt') === null) err(path, `图片缺少 alt：${attr(m[0], 'src')}`);
  {
    const main = html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html;
    let prev = 1;
    for (const m of main.matchAll(/<h([1-6])[\s>]/gi)) {
      const lv = Number(m[1]);
      if (lv > prev + 1) { warn(path, `标题层级跳级：h${prev} → h${lv}`); break; }
      prev = lv;
    }
  }

  // 链接
  for (const m of html.matchAll(/<a\s[^>]*>/gi)) {
    const href = attr(m[0], 'href');
    if (!href || href.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(href)) continue;
    if (/^javascript:/i.test(href)) err(path, 'javascript: 链接');
    let internal = null;
    if (href.startsWith(SITE)) internal = href.slice(SITE.length) || '/';
    else if (href.startsWith('/') && !href.startsWith('//')) internal = href;
    if (internal === null) {
      const rel = attr(m[0], 'rel') ?? '';
      if (/^https?:/i.test(href) && attr(m[0], 'target') === '_blank' && !/noopener/.test(rel)) warn(path, `外链缺少 rel=noopener：${href}`);
      continue;
    }
    if (internal.startsWith('/api/')) continue;
    if (!resolves(internal)) err(path, `站内死链：${href}`);
    const p = internal.split('#')[0].split('?')[0];
    if (p && !p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) warn(path, `站内链接缺少结尾斜杠：${href}`);
  }

  // 正文
  const text = strip(html.match(/<main[\s\S]*?<\/main>/i)?.[0] ?? html);
  // 引号内的用语视为引用（例如：不承诺“永久解锁”），不计入
  const unquoted = text.replace(/[“「『][^”」』]{0,40}[”」』]/g, ' ');
  for (const re of BANNED) if (re.test(unquoted)) err(path, `出现禁用承诺用语：${unquoted.match(re)[0]}`);
  const kw = (text.match(/机场\s?IP/gi) ?? []).length;
  const density = text.length ? (kw * 4) / text.length : 0;
  if (text.length > 400 && density > 0.06) warn(path, `“机场 IP”密度 ${(density * 100).toFixed(1)}%（${kw} 次）`);
  if (!is404 && text.length < 200) warn(path, `正文偏少（${text.length} 字符）`);

  // FAQPage 必须与页面可见内容一致：每个问题与答案开头都要出现在正文中
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    const nodes = [data, ...(Array.isArray(data['@graph']) ? data['@graph'] : [])];
    for (const n of nodes) {
      if (n?.['@type'] !== 'FAQPage') continue;
      for (const q of n.mainEntity ?? []) {
        if (!text.includes(q.name)) err(path, `FAQPage 问题不在可见正文中：${q.name}`);
        const ans = String(q.acceptedAnswer?.text ?? '').replace(/\s+/g, ' ').slice(0, 30);
        if (ans && !text.includes(ans)) err(path, `FAQPage 答案不在可见正文中：${q.name}`);
      }
      if (path === '/') faqHome = (n.mainEntity ?? []).length;
    }
  }
  // 推广链接必须带 sponsored；收集站内入链
  for (const m of html.matchAll(/<a\s[^>]*>([\s\S]*?)<\/a>/gi)) {
    const href = attr(m[0], 'href') ?? '';
    const rel = attr(m[0], 'rel') ?? '';
    if (/推广链接/.test(m[1]) && !/sponsored/.test(rel)) err(path, `推广链接缺少 rel=sponsored：${href}`);
    if (href.startsWith('/') && !href.startsWith('//')) inbound.add(decodeURIComponent(href.split('#')[0].split('?')[0]));
  }
}

if (faqHome !== 30) err('/', `首页 FAQ 数量为 ${faqHome}，应为 30`);
for (const file of htmlFiles) {
  const rel = '/' + relative(DIST, file).split(sep).join('/');
  if (!rel.endsWith('/index.html')) continue;
  const p = rel.slice(0, -'index.html'.length);
  if (p !== '/' && p !== '/404/' && !noindexPaths.has(p) && !inbound.has(p)) err(p, '孤立页面：没有任何站内链接指向它');
}

for (const [label, map] of [['标题', titles], ['description', descs], ['H1', h1s]]) {
  for (const [value, paths] of map) if (paths.length > 1) err(paths.join(', '), `${label}重复：${value}`);
}

// sitemap
const sitemapPath = join(DIST, 'sitemap.xml');
let sitemapCount = 0;
if (!existsSync(sitemapPath)) err('/sitemap.xml', '不存在');
else {
  const xml = readFileSync(sitemapPath, 'utf8');
  const seen = new Set();
  for (const m of xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod><\/url>/g)) {
    sitemapCount++;
    const loc = m[1];
    const lastmod = m[2];
    if (!loc.startsWith(SITE + '/')) err('/sitemap.xml', `loc 不是本站绝对地址：${loc}`);
    const p = loc.slice(SITE.length);
    if (seen.has(p)) err('/sitemap.xml', `重复 URL：${loc}`);
    seen.add(p);
    if (!resolves(p)) err('/sitemap.xml', `URL 不存在：${loc}`);
    if (noindexPaths.has(p)) err('/sitemap.xml', `包含 noindex 页面：${loc}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(lastmod) || Number.isNaN(Date.parse(lastmod))) err('/sitemap.xml', `lastmod 非法：${lastmod}`);
    else if (Date.parse(lastmod) > Date.now() + 86400000) err('/sitemap.xml', `lastmod 晚于今天：${loc} ${lastmod}`);
  }
  if (!sitemapCount) err('/sitemap.xml', '没有任何 URL');
  // 可索引页面是否都在 sitemap 中
  for (const file of htmlFiles) {
    const rel = '/' + relative(DIST, file).split(sep).join('/');
    if (!rel.endsWith('/index.html')) continue;
    const p = rel.slice(0, -'index.html'.length);
    if (!noindexPaths.has(p) && !seen.has(p) && p !== '/404/') warn(p, '可索引页面未列入 sitemap');
  }
}

// robots.txt
const ROBOTS = `User-agent: *
Allow: /
Disallow: /api/
Disallow: /admin/
Disallow: /preview/

Sitemap: https://jichangip.blog/sitemap.xml`;
const robotsFile = join(DIST, 'robots.txt');
if (!existsSync(robotsFile)) err('/robots.txt', '不存在');
else if (readFileSync(robotsFile, 'utf8').replace(/\r\n/g, '\n').trim() !== ROBOTS) err('/robots.txt', '内容与规范不一致');

console.log(`SEO 审计：${pages} 个 HTML 页面，sitemap ${sitemapCount} 个 URL，noindex ${noindexPaths.size} 个`);
if (warnings.length) {
  console.log(`\n警告（${warnings.length}）：`);
  for (const w of warnings) console.log('  ! ' + w);
}
if (errors.length) {
  console.log(`\n错误（${errors.length}）：`);
  for (const e of errors) console.log('  ✕ ' + e);
  process.exit(1);
}
console.log('\n没有发现错误。');
