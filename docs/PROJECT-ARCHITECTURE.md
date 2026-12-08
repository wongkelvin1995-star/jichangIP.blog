# 项目架构

## 总览

```text
浏览器 ──► Cloudflare Pages（静态 HTML/CSS/JS，dist/）
   │
   ├─► /api/*  Pages Functions（functions/api/，仅 /api/* 走函数，见 public/_routes.json）
   │      ├─ 读取 CF-Connecting-IP 与 request.cf（出口地址、ASN、位置）
   │      ├─ 调用已配置的数据源（白名单域名 + HTTPS + 超时）
   │      └─ 计算 IP 信誉评分 V1.0，返回 JSON（Cache-Control: private, no-store）
   │
   ├─► WebRTC（STUN，浏览器本地）、延迟（本站 /api/network/latency）、浏览器环境（本地）
   ├─► 可选：单栈探针 / 额外出口探针 / 自建 DNS 设施（由环境变量启用）
   └─► 服务连通性：经用户同意后以 no-cors 方式请求公开 favicon
```

## 技术选择

| 层 | 选择 | 原因 |
|---|---|---|
| 站点生成 | Astro 7，`trailingSlash: 'always'`，目录格式输出 | 正文全部静态生成，可被 Bing 直接抓取 |
| 内容 | Astro 内容集合（`src/content.config.ts`）+ Zod 校验 | 文章、知识页、机场档案、检测报告的字段在构建时强校验 |
| 检测 API | Cloudflare Pages Functions | 能直接拿到真实连接地址与 `request.cf` 边缘信息 |
| 前端交互 | 原生 TypeScript（Astro `<script>`），无框架 | 体积小；脚本全部外链，配合 CSP `script-src 'self'` |
| 测试 | Vitest（单元）+ Playwright（端到端，Edge） | |

## 目录与模块

```text
src/lib/ip-validation/   parseIPv4 / parseIPv6（RFC 5952 规范化）/ checkPublicIp / maskIp / reverseForDnsbl
src/lib/types.ts         9 种检测状态、数据源运行记录、情报结果类型
src/lib/scoring/         reputation.ts（IP 信誉 V1.0）、consistency.ts（环境一致性）
src/lib/providers/
  http.ts                safeFetch：域名白名单、仅 https:443、禁止 URL 凭据、手动重定向逐跳校验、超时
  env.ts                 环境变量与绑定类型
  sources.ts             各数据源适配器：cloudflare / ipinfo / maxmind / abuseipdb / rdap / tor / dnsbl
  intelligence.ts        并行调用适配器，汇总 ASN、定位、IP 类型、评分信号
src/lib/server/
  api.ts                 JSON 响应与安全头、CORS 白名单、来源校验、限流、IP 哈希、日志脱敏、请求体大小限制
  intel-handler.ts       情报查询的共用流程（校验 → 限流 → 边缘缓存 → 评分）
src/lib/client/
  checks.ts              WebRTC、延迟、浏览器环境、连通性、探针、DNS 检测
  tasks.ts               16 项检测任务定义与“数据源状态 → 检测状态”映射
  dashboard.ts           仪表盘：模式切换、授权、取消、重测、隐藏 IP、评分环、导出
  simulator.ts           评分模拟实验室（只使用 IANA 文档地址）
  report.ts              文字 / JSON / PNG 报告生成
src/lib/seo/             JSON-LD 构造器（WebSite、Organization、Person、BreadcrumbList、Article、FAQPage、WebApplication 等）
src/lib/airports.ts      机场档案的展示规则（样本数、测试日数、90 天过期）
src/data/site.ts         站点信息、导航、页脚、前端公开配置、首页 FAQ
```

## API 端点

| 端点 | 方法 | 说明 |
|---|---|---|
| `/api/ip/current` | GET | 服务器观察到的访问者地址、是否公网、Cloudflare 边缘信息 |
| `/api/ip/intelligence?consent=1` | GET | 访问者自身地址的公开情报 + 信誉评分；无 `consent=1` 返回 400 |
| `/api/ip/lookup` | POST `{ip, consent:true}` | 手动查询任意公网地址；GET 返回 405（避免目标地址进 URL 与日志） |
| `/api/network/exit` | GET | 多出口一致性探针（可部署到多个主机名） |
| `/api/network/ipv4`、`/api/network/ipv6` | GET | 单栈探针，带 `familyMismatch` 自检 |
| `/api/network/latency` | GET | 延迟测量用的极小响应 |
| `/api/network/dns` | POST `{token}` | 从自建 DNS 设施取回解析器观测；未配置返回 `not_configured` |
| `/api/providers/status` | GET | 各数据源是否已配置（不暴露密钥） |
| `/api/*` 其他 | — | 404 JSON |

所有 API 响应：`Cache-Control: private, no-store`、`X-Robots-Tag: noindex`、`X-Content-Type-Options: nosniff`。

## 检测流程（真实检测模式）

1. `GET /api/ip/current` 取得出口地址。
2. 并行：情报查询（勾选授权时调用第三方，否则只用 Cloudflare 边缘信息）、IPv4/IPv6 探针、WebRTC、延迟、浏览器环境、连通性（需授权）、DNS、多出口。
3. 每个任务的状态只来自真实执行结果；未配置、超时、未知都不计为通过。
4. 汇总环境一致性评分（与信誉评分独立）。
5. 导出报告默认脱敏。

手动查询模式只返回目标地址的公开情报，访问者环境相关任务显示“暂不支持”。

## 内容与数据

- `src/content/articles/`：研究文章（/blog/）
- `src/content/guides/`：知识、网络实验室、工具页（/knowledge/、/network-lab/、/tools/）
- `src/content/airports/`、`src/content/reports/`：由 `scripts/import-airports.mjs` 从 `data/airport-sources/*.md` 生成，详见 [AIRPORT-DATA-SCHEMA.md](AIRPORT-DATA-SCHEMA.md)

## 构建产物

- 77 个 HTML 页面（含 404），`sitemap.xml`（76 个 URL）、`robots.txt`、`_headers`、`_routes.json`
- 设置 `INDEXNOW_KEY` 后额外生成 `/<key>.txt`
