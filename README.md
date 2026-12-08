# 机场 IP｜jichangip.blog

机场 IP（Airport IP）是一个中文 IP 研究站点：真实的出口 IP 检测工具、公开的 IP 信誉评分方法、机场出口 IP 档案，以及 IP 纯净度、原生 IP、DNS / WebRTC 泄漏等常青知识内容。

- 线上域名：https://jichangip.blog/
- 编辑：凯文 Kelvin（创办人及负责编辑，公开邮箱 kelvin1wong@proton.me）
- 技术栈：Astro 7（静态生成）+ Cloudflare Pages Functions（检测 API）+ 原生 TypeScript 前端脚本
- 界面：Swiss IP Editorial Grid PRO（简体中文，320–1440 px 响应式）

## 快速开始

需要 Node.js 22 及以上。

```powershell
npm install
npm run build
npm run preview        # wrangler pages dev dist，打开 http://localhost:8788
```

`npm run dev` 只启动 Astro 开发服务器，不包含 `/api/*`。要测试检测功能，请用 `npm run build` + `npm run preview`。

本地密钥写入 `.dev.vars`，构建时的公开变量写入 `.env`，两者都参考 [.env.example](.env.example)。不配置任何密钥也能运行：免密钥数据源（Cloudflare 边缘信息、RDAP、Tor 出口列表）正常工作，其余检测项显示“数据源未配置”。

## 常用命令

| 命令 | 作用 |
|---|---|
| `npm run import:airports` | 从 `data/airport-sources/*.md` 导入机场档案与检测报告 |
| `npm run build` | 构建静态站点到 `dist/` |
| `npm run preview` | 本地运行静态站点 + Pages Functions |
| `npm run check` | `astro check` + Functions 的 TypeScript 检查 |
| `npm run lint` | ESLint |
| `npm test` | Vitest 单元测试（IP 校验、评分模型、任务状态） |
| `npm run test:e2e` | Playwright 端到端测试（默认用本机 Edge，自动启动或复用 8788 端口） |
| `npm run audit:seo` | 对 `dist/` 做 SEO 审计（标题、H1、canonical、sitemap、结构化数据、死链等） |
| `npm run indexnow` | 向 IndexNow 提交新增或变化的 URL |
| `npm run qa` | check → lint → test → build → audit:seo |

## 目录

```text
functions/api/         Pages Functions：/api/ip/*、/api/network/*、/api/providers/status
src/lib/ip-validation/ IP 解析、公网判定、脱敏
src/lib/scoring/       IP 信誉评分 V1.0、环境一致性评分
src/lib/providers/     数据源适配器（白名单 + 超时 + 安全重定向）
src/lib/server/        API 公共逻辑（CORS、限流、日志脱敏、缓存）
src/lib/client/        浏览器端：仪表盘、16 项任务、模拟器、报告导出
src/content/           文章、知识页、机场档案、检测报告（内容集合）
src/pages/             路由
data/airport-sources/  机场资料 MD 原件
scripts/               导入、SEO 审计、IndexNow、OG 模板
tests/                 单元测试；tests/e2e 为 Playwright
docs/                  架构、评分、数据源、部署、SEO、QA 文档
```

## 文档

- [项目架构](docs/PROJECT-ARCHITECTURE.md)
- [SEO 关键词映射](docs/SEO-KEYWORD-MAP.md)
- [IP 评分方法](docs/IP-SCORING-METHODOLOGY.md)
- [数据源配置](docs/API-PROVIDER-SETUP.md)
- [机场数据结构](docs/AIRPORT-DATA-SCHEMA.md)
- [隐私与安全](docs/PRIVACY-AND-SECURITY.md)
- [Cloudflare 部署](docs/CLOUDFLARE-DEPLOYMENT.md)
- [Bing 提交指南](docs/BING-SUBMISSION-GUIDE.md)
- [最终验收报告](docs/FINAL-QA-REPORT.md)

## 原则

- 不伪造检测结果：未配置、超时、未知的检测项不计为通过，覆盖率低于 70% 不显示信誉数值。
- 机场资料中的品牌宣传均标注为“官方声明”，与编辑实测分开展示；没有实测的项目标为“未验证”。
- 不提供指纹伪造、风控规避或账号限制绕过功能；不使用第三方私有接口。
- 密钥只存在于服务端环境变量。
