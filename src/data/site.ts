/** 站点常量、导航、FAQ 与客户端公开配置 */

export const SITE = {
  origin: 'https://jichangip.blog',
  name: '机场 IP',
  nameEn: 'Airport IP',
  tagline: '不只是机场推荐，更关注每一个出口 IP 背后的网络质量。',
  tagline2: '从机场 IP 检测到机场选择，让每一次网络连接更有依据。',
  editor: '凯文',
  /** 结构化数据与作者卡片中使用的完整署名 */
  editorFull: '凯文 Kelvin',
  editorSlug: 'kevin',
  launched: '2026-12-07',
  locale: 'zh_CN',
  /** 站长公开的联系邮箱（2026-12-08 站长提供）；可用 PUBLIC_CONTACT_EMAIL 覆盖 */
  contactEmail: (import.meta.env.PUBLIC_CONTACT_EMAIL as string | undefined) || 'kelvin1wong@proton.me',
};

export const NAV = [
  { href: '/ip-check/', label: 'IP 检测' },
  { href: '/ip-purity/', label: 'IP 纯净度' },
  { href: '/airport-ip-recommendation/', label: '机场 IP 推荐' },
  { href: '/airport-ip/', label: '机场 IP 档案' },
  { href: '/knowledge/', label: '知识百科' },
  { href: '/network-lab/', label: '网络实验室' },
  { href: '/tools/', label: '工具' },
  { href: '/blog/', label: '研究文章' },
  { href: '/methodology/', label: '方法' },
];

export const FOOTER_GROUPS = [
  {
    title: '检测与评分',
    links: [
      { href: '/ip-check/', label: 'IP 检测' },
      { href: '/ip-purity/', label: 'IP 纯净度研究' },
      { href: '/ip-purity/simulator/', label: 'IP 信誉模拟实验室' },
      { href: '/methodology/', label: '数据方法与评分模型' },
    ],
  },
  {
    title: '机场 IP 研究',
    links: [
      { href: '/airport-ip-recommendation/', label: '机场 IP 推荐名单' },
      { href: '/airport-ip/', label: '机场 IP 档案' },
      { href: '/airport-ip/reports/', label: '站长实测记录' },
      { href: '/airport-ip/compare/', label: '出口 IP 对比表' },
      { href: '/tools/ippure/', label: 'IPPURE 工具研究' },
    ],
  },
  {
    title: '知识与工具',
    links: [
      { href: '/knowledge/', label: '网络知识百科' },
      { href: '/network-lab/', label: '网络实验室' },
      { href: '/tools/dns-leak/', label: 'DNS 泄漏检测' },
      { href: '/tools/webrtc/', label: 'WebRTC 检测' },
      { href: '/tools/asn/', label: 'ASN 查询' },
    ],
  },
  {
    title: '关于本站',
    links: [
      { href: '/about/', label: '关于机场 IP' },
      { href: '/author/kevin/', label: '编辑凯文' },
      { href: '/editorial-policy/', label: '编辑政策与纠错' },
      { href: '/disclosure/', label: '商业合作披露' },
      { href: '/privacy/', label: '隐私政策' },
      { href: '/contact/', label: '联系我们' },
    ],
  },
];

/** 浏览器端检测配置（全部为公开信息，构建时注入） */
export const CLIENT_CONFIG = {
  ipv4ProbeUrl: (import.meta.env.PUBLIC_IPV4_PROBE_URL as string | undefined) || null,
  ipv6ProbeUrl: (import.meta.env.PUBLIC_IPV6_PROBE_URL as string | undefined) || null,
  exitProbeUrls: ((import.meta.env.PUBLIC_EXIT_PROBE_URLS as string | undefined) || '').split(',').map((s) => s.trim()).filter(Boolean),
  dnsProbeDomain: (import.meta.env.PUBLIC_DNS_PROBE_DOMAIN as string | undefined) || null,
  stunUrl: (import.meta.env.PUBLIC_STUN_URL as string | undefined) || 'stun:stun.cloudflare.com:3478',
  /** 服务连通性：只请求各服务公开的 favicon 资源，不带 Cookie，不读取响应内容 */
  connectivity: [
    { name: 'ChatGPT', url: 'https://chatgpt.com/favicon.ico' },
    { name: 'Claude', url: 'https://claude.ai/favicon.ico' },
    { name: 'Gemini', url: 'https://gemini.google.com/favicon.ico' },
    { name: 'YouTube', url: 'https://www.youtube.com/favicon.ico' },
    { name: 'GitHub', url: 'https://github.com/favicon.ico' },
    { name: 'Wikipedia', url: 'https://www.wikipedia.org/static/favicon/wikipedia.ico' },
  ],
};
export type ClientConfig = typeof CLIENT_CONFIG;

export interface FaqItem {
  q: string;
  a: string[];
  link?: { href: string; label: string };
}

// 首页 FAQ 见 src/data/faq.ts（30 个问题，全部默认展开）

