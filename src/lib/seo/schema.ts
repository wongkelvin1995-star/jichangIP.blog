/** JSON-LD 结构化数据：只描述页面真实存在的内容，不输出 Review / AggregateRating */
import { SITE } from '../../data/site';

export interface Crumb {
  name: string;
  href: string;
}

export const abs = (path: string) => new URL(path, SITE.origin).toString();

export const orgId = `${SITE.origin}/#organization`;
export const personId = `${SITE.origin}/author/kevin/#person`;
const AUTHOR_REF = { '@type': 'Person', '@id': personId, name: SITE.editorFull, url: `${SITE.origin}/author/kevin/` };
export const websiteId = `${SITE.origin}/#website`;

export function websiteSchema() {
  return {
    '@type': 'WebSite',
    '@id': websiteId,
    url: abs('/'),
    name: SITE.name,
    alternateName: SITE.nameEn,
    inLanguage: 'zh-CN',
    publisher: { '@id': orgId },
  };
}

export function organizationSchema() {
  return {
    '@type': 'Organization',
    '@id': orgId,
    name: `${SITE.name}（${SITE.nameEn}）`,
    url: abs('/'),
    logo: { '@type': 'ImageObject', url: abs('/logo.svg'), width: 64, height: 64 },
  };
}

export function personSchema() {
  return {
    '@type': 'Person',
    '@id': personId,
    name: SITE.editorFull,
    alternateName: SITE.editor,
    url: abs('/author/kevin/'),
    jobTitle: '创办人及负责编辑',
    ...(SITE.contactEmail ? { email: `mailto:${SITE.contactEmail}` } : {}),
    description: '机场 IP 博客编辑与内容维护者，研究机场 IP、IP 纯净度、机场出口网络及使用体验。',
    homeLocation: { '@type': 'Place', name: '广东广州', address: { '@type': 'PostalAddress', addressLocality: '广州', addressRegion: '广东', addressCountry: 'CN' } },
    knowsAbout: ['机场 IP', 'IP 纯净度', '原生 IP', '独享 IP', 'IP 检测', '机场出口网络质量'],
    worksFor: { '@id': orgId },
  };
}

/** /blog/ 列表页：Blog + BlogPosting 摘要 */
export function blogSchema(b: { name: string; description: string; path: string; posts: { title: string; href: string; published: Date; updated: Date }[] }) {
  return {
    '@type': 'Blog',
    name: b.name,
    description: b.description,
    url: abs(b.path),
    inLanguage: 'zh-CN',
    isPartOf: { '@id': websiteId },
    author: AUTHOR_REF,
    publisher: { '@id': orgId },
    blogPost: b.posts.map((p) => ({
      '@type': 'BlogPosting',
      headline: p.title,
      url: abs(p.href),
      datePublished: p.published.toISOString().slice(0, 10),
      dateModified: p.updated.toISOString().slice(0, 10),
      author: AUTHOR_REF,
    })),
  };
}

export function breadcrumbSchema(crumbs: Crumb[]) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: c.name, item: abs(c.href) })),
  };
}

export function articleSchema(a: { title: string; description: string; path: string; published: Date; updated: Date; type?: 'Article' | 'BlogPosting' }) {
  return {
    '@type': a.type ?? 'BlogPosting',
    headline: a.title,
    description: a.description,
    mainEntityOfPage: abs(a.path),
    datePublished: a.published.toISOString().slice(0, 10),
    dateModified: a.updated.toISOString().slice(0, 10),
    inLanguage: 'zh-CN',
    author: AUTHOR_REF,
    publisher: { '@id': orgId },
  };
}

export function collectionSchema(c: { name: string; description: string; path: string; items: { name: string; href: string }[] }) {
  return {
    '@type': 'CollectionPage',
    name: c.name,
    description: c.description,
    url: abs(c.path),
    inLanguage: 'zh-CN',
    isPartOf: { '@id': websiteId },
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: c.items.map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, url: abs(it.href) })),
    },
  };
}

export function webAppSchema(a: { name: string; description: string; path: string }) {
  return {
    '@type': 'WebApplication',
    name: a.name,
    description: a.description,
    url: abs(a.path),
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any (web browser)',
    inLanguage: 'zh-CN',
    isAccessibleForFree: true,
    publisher: { '@id': orgId },
  };
}

export function faqSchema(items: { q: string; a: string[] }[]) {
  return {
    '@type': 'FAQPage',
    mainEntity: items.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a.join('\n') },
    })),
  };
}

export function graph(...nodes: object[]) {
  return { '@context': 'https://schema.org', '@graph': nodes };
}

/** /contact/：ContactPage，联系方式只使用站长公开的邮箱 */
export function contactPageSchema(c: { name: string; description: string; path: string }) {
  return {
    '@type': 'ContactPage',
    name: c.name,
    description: c.description,
    url: abs(c.path),
    inLanguage: 'zh-CN',
    isPartOf: { '@id': websiteId },
    about: { '@id': orgId },
    mainEntity: { '@id': personId },
  };
}