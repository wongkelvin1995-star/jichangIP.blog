import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const source = z.object({
  name: z.string(),
  url: z.url(),
});

/** 原创研究文章：/blog/<slug>/ */
const articles = defineCollection({
  loader: glob({ pattern: '[^_]*.md', base: './src/content/articles' }),
  schema: z.object({
    title: z.string().min(8),
    description: z.string().min(40).max(160),
    summary: z.string().min(40),
    author: z.literal('kevin'),
    published: z.coerce.date(),
    updated: z.coerce.date(),
    category: z.string(),
    order: z.number().int(),
    relatedTools: z.array(z.string().startsWith('/')).default([]),
    related: z.array(z.string()).default([]),
    sources: z.array(source).min(1),
  }),
});

/** 知识 / 网络实验室 / 工具 页面正文：/<section>/<slug>/ */
const guides = defineCollection({
  loader: glob({ pattern: '[^_]*.md', base: './src/content/guides' }),
  schema: z.object({
    title: z.string().min(8),
    h1: z.string().min(4),
    description: z.string().min(40).max(160),
    section: z.enum(['knowledge', 'network-lab', 'tools']),
    slug: z.string().regex(/^[a-z0-9-]+$/),
    published: z.coerce.date(),
    updated: z.coerce.date(),
    keywords: z.array(z.string()).default([]),
    tool: z.enum(['asn', 'dns', 'webrtc', 'none']).default('none'),
    order: z.number().int().default(100),
    sources: z.array(source).min(1),
    related: z.array(z.string().startsWith('/')).default([]),
  }),
});

const verification = z.enum([
  'editor-tested', // 编辑实测
  'official-verified', // 官方资料已核实
  'official-claim', // 官方声明
  'user-submitted', // 用户提交
  'third-party', // 第三方公开资料
  'pending', // 待核实
  'expired', // 资料已过期
  'conflict', // 存在资料冲突
]);

/** 机场品牌资料：由 scripts/import-airports.mjs 从 data/airport-sources/*.md 生成 */
const airports = defineCollection({
  loader: glob({ pattern: '[^_]*.md', base: './src/content/airports' }),
  schema: z.object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string(),
    englishName: z.string().nullable(),
    listOrder: z.number().int(),
    officialUrl: z.url().nullable(),
    affiliateUrl: z.url().nullable(),
    couponCode: z.string().nullable(),
    couponDiscount: z.string().nullable(),
    regions: z.string().nullable(),
    nodeCount: z.number().int().nullable(),
    lineType: z.string().nullable(),
    protocol: z.string().nullable(),
    devices: z.string().nullable(),
    platforms: z.string().nullable(),
    entryPrice: z.string().nullable(),
    brandIpClaim: z.string().nullable(),
    profileStatus: verification,
    ipTestStatus: verification,
    commercialRelationship: z.string(),
    sourceFile: z.string(),
    sourceUpdated: z.coerce.date(),
    ipSampleCount: z.number().int(),
    testDates: z.array(z.string()),
    reportSlugs: z.array(z.string()).default([]),
  }),
});

/** 站长实测记录：/airport-ip/reports/<slug>/ */
const reports = defineCollection({
  loader: glob({ pattern: '[^_]*.md', base: './src/content/reports' }),
  schema: z.object({
    slug: z.string().regex(/^[a-z0-9-]+$/),
    title: z.string(),
    brandSlug: z.string(),
    brandName: z.string(),
    kind: z.enum(['exit-ip-sample', 'latency-snapshot', 'speed-test']),
    testDate: z.string().nullable(),
    testWindow: z.string().nullable(),
    tool: z.string().nullable(),
    node: z.string().nullable(),
    exitRegion: z.string().nullable(),
    asn: z.string().nullable(),
    operator: z.string().nullable(),
    ipMasked: z.string().nullable(),
    ipType: z.string().nullable(),
    reputationScore: z.string().nullable(),
    verification: verification,
    screenshots: z.array(z.string()).default([]),
    sourceFile: z.string(),
  }),
});

export const collections = { articles, guides, airports, reports };
