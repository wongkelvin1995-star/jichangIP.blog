# 最终验收报告

- 报告日期：2026-12-07
- 范围：本地构建与本地运行（`wrangler pages dev`，Windows 10，Node.js 26.13，Microsoft Edge）
- **站点尚未部署到 Cloudflare 生产环境**；凡依赖生产环境的项目都标为“未验证”。

## 一、结论摘要

| 项目 | 结果 |
|---|---|
| `astro check` + Functions TypeScript 检查 | 0 错误、0 警告 |
| ESLint | 0 问题 |
| Vitest 单元测试 | 3 个文件、57 项全部通过 |
| 构建 | 77 个 HTML 页面（76 个可索引页面 + 404） |
| SEO 审计（`npm run audit:seo`） | 0 错误、0 警告 |
| Playwright 端到端测试（Edge） | 39 项全部通过 |
| 构建产物中的密钥变量名 / 密钥 | 0 处 |

## 二、已完成的页面（76 个可索引 + 404）

| 类型 | 数量 | 路径 |
|---|---|---|
| 核心页面 | 17 | `/`、`/ip-check/`、`/ip-purity/`、`/ip-purity/simulator/`、`/airport-ip/`、`/airport-ip/compare/`、`/tools/`、`/knowledge/`、`/network-lab/`、`/methodology/`、`/blog/`、`/about/`、`/author/kevin/`、`/editorial-policy/`、`/disclosure/`、`/privacy/`、`/contact/` |
| 研究文章 | 12 | `/blog/<slug>/` |
| 知识 / 实验室 / 工具页 | 15 | 知识 7（`/knowledge/…`）、网络实验室 4（`/network-lab/…`）、工具 4（`/tools/ippure/`、`/tools/asn/`、`/tools/dns-leak/`、`/tools/webrtc/`） |
| 机场档案 | 20 | `/airport-ip/<slug>/` |
| 检测报告 | 12 | `/airport-ip/reports/` 及 11 篇报告 |
| 404 | 1 | noindex，不进 sitemap |

首页包含 22 个模块与 20 条可见 FAQ（FAQPage 结构化数据与页面内容一致）。

## 三、已实现的真实检测功能

| # | 检测项 | 实现方式 | 本地验证 |
|---|---|---|---|
| 01 | 出口 IP | `CF-Connecting-IP` | 已验证（本地为 127.0.0.1，被正确判为“非公网，结果未知”） |
| 02 | 多库地理定位 | Cloudflare + IPinfo + MaxMind + AbuseIPDB | 部分：只有 1 个来源时正确显示“无法交叉对比” |
| 03 | ASN | Cloudflare / IPinfo / MaxMind | 部分（Cloudflare 本地模拟值） |
| 04 | RDAP | IANA bootstrap → RIR | **已验证**：1.1.1.1 → APNIC 1.1.1.0/24 |
| 05 | IP 类型 | IPinfo / MaxMind / AbuseIPDB 分类投票 | 未验证（无密钥，正确显示“数据源未配置”） |
| 06 | 原生属性核查 | RDAP 注册国家 vs 定位国家 | 部分（缺定位国家时正确显示“结果未知”） |
| 07 | 匿名网络标记 | Tor 列表 + IPinfo 隐私检测 + AbuseIPDB | **Tor 已验证**（列表 1281 条）；VPN/代理/中继未验证 |
| 08 | 滥用信誉 | AbuseIPDB | 未验证（无密钥） |
| 09 | 黑名单 | Spamhaus DQS / 自配 DNSBL，经 Cloudflare DoH | 未验证（无密钥） |
| 10 | IPv4 / IPv6 | 单栈探针 | 未配置（需自建，见部署文档） |
| 11 | DNS 环境 | 自建权威 DNS | 未配置（需自建） |
| 12 | WebRTC | 浏览器 STUN，本地比较 | **已验证**：本地出口为回环地址时正确报告“暴露了不同公网地址” |
| 13 | 多出口一致性 | 额外出口探针 | 未配置（需自建） |
| 14 | 延迟 | 本站边缘，首个样本预热，取中位数 | **已验证** |
| 15 | 浏览器环境 | 本地语言 / 时区 | **已验证** |
| 16 | 服务连通性 | 授权后 no-cors 请求公开 favicon | 未授权路径已验证；授权后的真实网络结果未逐一核对 |

其他已验证行为：手动查询（私有 / 文档 / 非法地址返回 422，浏览器端也拦截）；缺少授权返回 400；GET 查询返回 405；跨站来源 403；10 次/分钟后返回 429；API 响应 `private, no-store` + `noindex`；导出 JSON 默认脱敏为 `1.1.*.*`；覆盖率 10% 时不显示信誉数值。

## 四、已完成的模拟功能

`/ip-purity/simulator/`：使用 IANA 文档地址（RFC 5737 / 3849），可设置滥用程度、匿名标记、网络类型、黑名单命中、数据源覆盖；实时计算 V1.0 评分、覆盖率、区间与扣分明细；方案 A/B 对比；导出 JSON / PNG 均带“模拟数据”标识。端到端测试验证：默认 85 分 → 勾选 Tor 55 分 → 取消全部数据源显示“数据不足”。模拟结果不会进入真实检测流程。

## 五、数据源

| 已接入且无需密钥（本地已验证） | 已接入、需要管理员提供密钥（未验证） | 需要管理员自建（未配置） |
|---|---|---|
| Cloudflare 边缘信息、IANA RDAP、Tor 出口列表 | `IPINFO_TOKEN`、`MAXMIND_ACCOUNT_ID` + `MAXMIND_LICENSE_KEY`、`ABUSEIPDB_API_KEY`、`SPAMHAUS_DQS_KEY`（或 `DNSBL_ZONES`） | IPv4/IPv6 单栈探针、额外出口探针、DNS 检测设施 |

另需设置：`IP_HASH_SALT`（必需）、`INDEXNOW_KEY`（建议）、`PUBLIC_CONTACT_EMAIL`（站长实际邮箱；未提供，联系页如实显示尚未公开）。

## 六、机场资料导入

| 项目 | 数量 |
|---|---|
| 读取的机场 MD 文件 | 1（`推荐机场资料库_20家_2026-12-07.md`） |
| 导入品牌 | 20 |
| 导入的编辑实测报告 | 11（出口 IP 样本 4、节点延迟快照 6、分地区测速 1） |
| 品牌方提供的测速（只作为官方声明展示，不生成报告） | 9 |
| 测试截图 | 0（资料中没有图片文件） |
| 跳过的条目 | 2：浪网“晚高峰节点实测图”与 U1S1“品牌方提供测速”在资料中标注为“待补充” |

出口样本：灵动云（日本5，AS45691 Dodo K.K.）、隐形人（香港03，AS32167）、飞V（新加坡，AS9664）、浪网（香港，AS32167）。资料中没有记录这些样本的完整 IP、IP 类型或信誉评分，页面显示“未记录”。

按编辑规则 V1.0（≥3 个出口样本、≥2 个检测日期、评分来源可核查），**目前没有品牌符合推荐资格**，页面如实展示每项条件的达成情况。

## 七、测试明细

### 单元测试（57 项）

- `tests/ip-validation.test.ts`：IPv4/IPv6 解析与规范化、`::ffff:` 映射、各类非公网地址拦截、脱敏、DNSBL 反转。
- `tests/scoring.test.ts`：信誉评分各维度阈值、分组封顶、覆盖率门槛、暂定评分与区间、缺失数据不计零风险；一致性评分适用性规则。
- `tests/tasks.test.ts`：数据源全部未配置 / 超时 / 错误时没有任何任务为“通过”；单一定位来源不判为一致。

### 端到端测试（39 项，`tests/e2e/site.spec.ts`）

- 22 个关键页面：200、唯一 H1、canonical 正确、无控制台错误或 CSP 报错；未知路径 404。
- 响应式：22 个页面在 320 / 375 / 390 / 430 / 768 / 1024 / 1440 px 下均无横向溢出。
- 仪表盘：真实检测 16 项全部结束且无“等待 / 正在检测”残留；回环出口不判为通过；DNS 显示“数据源未配置”；手动查询私有地址被拦截；1.1.1.1 返回 APNIC；导出默认脱敏。
- 模拟器：评分变化与表单不跳转。
- API：405 / 400 / 422 / 403、`no-store`、`noindex`、DNS `not_configured`。
- robots.txt 与 sitemap.xml。

### SEO 审计

77 个 HTML、76 个 sitemap URL：标题 / 描述 / H1 无重复，canonical 全部正确，无年份标题（带日期的检测报告除外），JSON-LD 可解析且无 Review / AggregateRating，无站内死链，sitemap URL 全部存在且无 noindex，robots.txt 与规范一致，无禁用承诺用语，无关键词堆砌警告。

## 八、已修复的问题

| 问题 | 修复 |
|---|---|
| 导入脚本用 `URL.pathname` 导致中文路径被编码 | 改用 `fileURLToPath` |
| 测试日期区间只保留了第一天 | 保留“X 至 Y” |
| “待补充”占位条目被误判为品牌测速 | 跳过并记入 warnings；来源不明的条目同样跳过 |
| 边缘缓存保存了明文 IP，与隐私声明不符 | 缓存体置空 IP、键为加盐哈希，读取时还原 |
| `webrtcPublic` 可能在声明前被访问 | 声明移到 `runSelf` 顶部 |
| 小资源被内联为脚本，违反 CSP | `assetsInlineLimit: 0` |
| 模拟器表单使用内联 `onsubmit`，被 CSP 拦截（浏览器 QA 发现） | 改为脚本中 `addEventListener` |
| 授权复选框无障碍名称为“on” | 增加 `aria-label` |
| `GET /api/network/dns` 落入兜底 404 | 返回 405，与 lookup 一致 |
| `astro check` 类型错误（任务初始状态的类型断言） | 改为显式构建对象 |
| Zod `z.string().url()` 弃用提示 | 改为 `z.url()` |
| Functions 类型检查误包含依赖 `astro:content` 的模块 | 调整 `tsconfig.functions.json` 范围 |
| 数据源适配器中散落的 `any` | 统一为带说明的 `LooseJson` 类型，字段使用前均校验 |
| `og-default.png` 缺失（审计发现 76 处） | 由 `scripts/og-template.html` 经 Edge 无头截图生成 1200×630 图片 |
| 未使用的参数 | 删除 |

没有为了通过测试而删除功能、放宽断言或伪造数据。审计脚本的两条豁免（引号内的禁用用语视为引用；检测报告标题中的日期是测试事实）都在脚本中注明。

## 九、尚未解决的技术限制与未验证项目

1. **生产环境未验证**：Cloudflare 真实 `request.cf`、边缘缓存、HSTS/CSP 响应头、www 重定向、多实例限流都只在本地模拟环境中验证过。
2. **真实公网出口检测未验证**：本地出口是 127.0.0.1，真实地址的完整链路需部署后验证。本地 wrangler 提供的 `cf` 地理信息来自开发机网络，因此本地页面会出现“出口为回环地址但有国家/ASN”的组合，生产环境不会出现。
3. **需要密钥的数据源未验证**：IPinfo、MaxMind、AbuseIPDB、Spamhaus DQS 的请求与字段映射按官方文档编写，未用真实密钥测试。
4. **未部署的设施**：IPv4/IPv6 单栈探针、多出口探针、DNS 检测设施。对应检测项如实显示“数据源未配置”。另外，Cloudflare 代理的主机名默认双栈，单栈探针很可能需要部署在非代理主机上。
5. **应用层限流只在单实例内生效**，生产环境需配置 WAF 速率限制规则。
6. **评分模型未经实测校准**，页面与文档均已说明。
7. **未运行 Lighthouse / PageSpeed**，性能与可访问性评分未测。
8. **未做真机测试**：响应式只在 Edge 中按视口宽度验证，未在 iOS Safari、Android 真机上测试。
9. **PNG 导出与打印**：功能已实现，端到端只验证了 JSON 导出的脱敏；PNG 与打印输出未做自动化比对。
10. **机场资料**：没有截图、没有完整 IP 与信誉评分记录，因此没有品牌符合推荐资格；联系邮箱未提供。
11. 项目目录不是 Git 仓库。

## 十、部署步骤（摘要）

1. `npm install`，`npm run qa`，`npm run test:e2e`。
2. 创建 Cloudflare Pages 项目（构建命令 `npm run build`，输出 `dist`，`NODE_VERSION=22`）。
3. 设置 `IP_HASH_SALT` 及已有的数据源密钥；按需设置 `PUBLIC_*` 与 `INDEXNOW_KEY`。
4. 绑定 `jichangip.blog` 与 `www`，建立 www → 根域 301。
5. 添加 WAF 速率限制规则。
6. 按部署文档的清单逐项验证。

详见 [CLOUDFLARE-DEPLOYMENT.md](CLOUDFLARE-DEPLOYMENT.md)。

## 十一、Bing Webmaster Tools 提交步骤（摘要）

1. 添加站点并通过 DNS CNAME 验证。
2. 提交 `https://jichangip.blog/sitemap.xml`。
3. 设置 `INDEXNOW_KEY` 并部署，确认 `/<key>.txt` 可访问，运行 `npm run indexnow -- --all`。
4. 之后每次内容更新运行 `npm run indexnow`（只提交变化的 URL）。
5. 用 URL 检查与网站扫描确认抓取状态。

详见 [BING-SUBMISSION-GUIDE.md](BING-SUBMISSION-GUIDE.md)。

---

## V2.0 验收（2026-12-08）

### 自动检查结果（本机实际运行）
- `astro check`：64 个文件，0 错误 0 警告；`tsc -p tsconfig.functions.json`：通过
- ESLint：通过；Vitest：3 个文件 57 项通过
- `astro build`：81 个页面
- `npm run audit:seo`：81 个 HTML、sitemap 80 个 URL、noindex 1 个（404），0 错误。V2 新增检查项：html lang、图片 alt、标题层级、FAQPage 与可见正文一致、首页 FAQ = 30、推广链接带 sponsored、孤立页面
- Playwright（Edge）：46 项全部通过，包括 23 个关键页面 × 10 个宽度（320/360/375/390/430/768/1024/1280/1440/1920）无横向溢出、首页推荐顺序 1–20、30 个 FAQ 默认可见、推荐页地区筛选、情报接口失败时显示“数据暂不可用”

### 内容统计
- 站长 MD：1 份；展示品牌：20 家（顺序与 MD 序号一致，构建时校验）
- 已确认最低价格：20 家；有年付资料并计算年付折算月价：20 家（均为小流量年付套餐）
- 有证据支持的品牌体验评分：0 家（MD 未提供任何分值，全部显示“待补充评分”）
- 品牌介绍：20 段，200–277 个汉字
- 专题文章：12 篇（新增 3 篇、扩写 9 篇），正文 1527–1774 个汉字；研究文章总数 15 篇
- 首页 FAQ：30 个，答案 128–153 个汉字，全部服务端输出、默认展开
- 首页研究模块正文：1275 个汉字

### 未完成 / 待补充（如实记录）
- 品牌 LOGO：MD 未提供图片，使用文字标识（monogram），未冒用官方标志
- 品牌体验评分：等待站长提供分值或更多实测记录
- BingSiteAuth.xml：需要 Bing Webmaster Tools 生成的验证码，未提供，未创建
- IndexNow：脚本已就绪（`scripts/indexnow.mjs`），尚未部署，未提交
- 资料疑点：大佬云 ¥19.99 套餐未标注月付；飞V 年付价格仅以折扣百分比给出；梯子云优惠码适用范围不明；浪网晚高峰测试待补充；Sogo云客户端资料自相矛盾；光速云套餐未标周期；第 11–20 家无站长实测记录；多家节点数量前后不一致
