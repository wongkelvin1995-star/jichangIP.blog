/**
 * /sitemap.xml —— 只收录正式、可索引的内容页面。
 * lastmod 取自内容本身的更新日期（静态页面使用其最后实际修改日期），不在构建时批量刷新。
 * 不收录：API、404、模拟报告、查询参数变体、noindex 页面。
 */
import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';

const SITE = 'https://jichangip.blog';
/** 静态页面与其内容最后修改日期（修改页面时请同步更新） */
const STATIC_PAGES: Record<string, string> = {
  '/': '2026-12-08',
  '/airport-ip-recommendation/': '2026-12-08',
  '/ip-check/': '2026-12-07',
  '/ip-purity/': '2026-12-07',
  '/ip-purity/simulator/': '2026-12-07',
  '/airport-ip/': '2026-12-07',
  '/airport-ip/compare/': '2026-12-07',
  '/tools/': '2026-12-07',
  '/knowledge/': '2026-12-07',
  '/network-lab/': '2026-12-07',
  '/methodology/': '2026-12-07',
  '/blog/': '2026-12-08',
  '/about/': '2026-12-08',
  '/author/kevin/': '2026-12-08',
  '/editorial-policy/': '2026-12-08',
  '/disclosure/': '2026-12-08',
  '/privacy/': '2026-12-07',
  '/contact/': '2026-12-08',
};

const day = (d: Date) => d.toISOString().slice(0, 10);

export const GET: APIRoute = async () => {
  const urls: { loc: string; lastmod: string }[] = Object.entries(STATIC_PAGES).map(([p, d]) => ({ loc: p, lastmod: d }));
  for (const a of await getCollection('articles')) urls.push({ loc: `/blog/${a.id}/`, lastmod: day(a.data.updated) });
  for (const g of await getCollection('guides')) urls.push({ loc: `/${g.data.section}/${g.data.slug}/`, lastmod: day(g.data.updated) });
  for (const b of await getCollection('airports')) urls.push({ loc: `/airport-ip/${b.data.slug}/`, lastmod: day(b.data.sourceUpdated) });
  const reports = await getCollection('reports');
  if (reports.length) {
    urls.push({ loc: '/airport-ip/reports/', lastmod: '2026-12-07' });
    for (const r of reports) {
      const last = r.data.testDate?.match(/\d{4}-\d{2}-\d{2}/g)?.pop() ?? '2026-12-07';
      urls.push({ loc: `/airport-ip/reports/${r.data.slug}/`, lastmod: last });
    }
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${SITE}${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}
</urlset>
`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
