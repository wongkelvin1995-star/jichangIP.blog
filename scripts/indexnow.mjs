#!/usr/bin/env node
/**
 * IndexNow 提交（Bing 等）：只提交新增或 lastmod 变化的 URL。
 *
 * 用法（部署完成、线上已能访问 https://jichangip.blog/<key>.txt 之后）：
 *   INDEXNOW_KEY=xxxx npm run indexnow            # 提交变化的 URL
 *   INDEXNOW_KEY=xxxx npm run indexnow -- --dry-run
 *   INDEXNOW_KEY=xxxx npm run indexnow -- --all   # 首次全量提交
 *
 * 比较基准：data/indexnow-state.json（上一次成功提交时的 URL → lastmod）。
 * 只有在 IndexNow 返回 200/202 时才更新基准。
 * 密钥只从环境变量读取；构建时同样设置 INDEXNOW_KEY，站点会生成 /<key>.txt 验证文件。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SITE = 'https://jichangip.blog';
const HOST = 'jichangip.blog';
const STATE = join(ROOT, 'data', 'indexnow-state.json');
const SITEMAP = join(ROOT, 'dist', 'sitemap.xml');
const ENDPOINT = 'https://api.indexnow.org/indexnow';

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const all = args.has('--all');

const key = process.env.INDEXNOW_KEY ?? '';
if (!/^[a-zA-Z0-9-]{8,128}$/.test(key)) {
  console.error('未设置有效的 INDEXNOW_KEY（8–128 位字母、数字或连字符）。');
  process.exit(1);
}
if (!existsSync(SITEMAP)) {
  console.error('dist/sitemap.xml 不存在，请先运行 npm run build。');
  process.exit(1);
}

const xml = readFileSync(SITEMAP, 'utf8');
const current = {};
for (const m of xml.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)) {
  if (m[1].startsWith(SITE + '/')) current[m[1]] = m[2];
}
const previous = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')).urls ?? {} : {};
const changed = Object.keys(current).filter((u) => all || previous[u] !== current[u]);

console.log(`sitemap 共 ${Object.keys(current).length} 个 URL，需要提交 ${changed.length} 个${all ? '（--all）' : ''}。`);
if (!changed.length) process.exit(0);
for (const u of changed.slice(0, 20)) console.log('  ' + u);
if (changed.length > 20) console.log(`  …… 另 ${changed.length - 20} 个`);
if (dryRun) {
  console.log('--dry-run：未提交。');
  process.exit(0);
}

// 先确认线上验证文件可访问，避免提交后被判定为无效密钥
const keyLocation = `${SITE}/${key}.txt`;
try {
  const r = await fetch(keyLocation, { redirect: 'manual' });
  const body = r.ok ? (await r.text()).trim() : '';
  if (body !== key) {
    console.error(`验证文件 ${SITE}/<key>.txt 不可访问或内容不匹配（HTTP ${r.status}）。请确认构建时已设置 INDEXNOW_KEY 并已部署。`);
    process.exit(1);
  }
} catch (e) {
  console.error('无法访问验证文件：' + e.message);
  process.exit(1);
}

let ok = true;
for (let i = 0; i < changed.length; i += 10000) {
  const urlList = changed.slice(i, i + 10000);
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: HOST, key, keyLocation, urlList }),
  });
  console.log(`IndexNow 返回 HTTP ${res.status}（${urlList.length} 个 URL）`);
  if (res.status !== 200 && res.status !== 202) {
    ok = false;
    console.error(await res.text().catch(() => ''));
  }
}

if (ok) {
  writeFileSync(STATE, JSON.stringify({ submittedAt: new Date().toISOString(), urls: current }, null, 2) + '\n');
  console.log('已更新 data/indexnow-state.json。');
} else {
  process.exit(1);
}
