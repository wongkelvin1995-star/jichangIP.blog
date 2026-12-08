# Cloudflare 部署

站点部署为一个 Cloudflare Pages 项目：`dist/` 中的静态文件 + `functions/` 中的 Pages Functions（只处理 `/api/*`）。

> 以下步骤基于 Cloudflare Pages 当前的通用流程编写，**尚未在生产账户上实际执行**。控制台菜单名称可能随时间变化，以 Cloudflare 文档为准。

## 一、前提

- 域名 `jichangip.blog` 已接入 Cloudflare（NS 指向 Cloudflare）。
- 本地已能通过 `npm run qa` 和 `npm run test:e2e`。
- Node.js 22+。

## 二、创建 Pages 项目

### 方式 A：连接 Git 仓库（推荐）

1. 把项目推送到 GitHub / GitLab（`.gitignore` 已排除 `node_modules`、`dist`、`.env`、`.dev.vars`）。
2. Cloudflare 控制台 → Workers & Pages → 创建 → Pages → 连接到 Git。
3. 构建设置：
   - 框架预设：Astro（或“无”）
   - 构建命令：`npm run build`
   - 构建输出目录：`dist`
   - 环境变量 `NODE_VERSION`：`24`（Astro 7.4 要求 Node ≥ 22.23.4）
4. `functions/` 目录会被自动识别为 Pages Functions。

### 方式 B：命令行直接上传

```powershell
npm run build
```

```powershell
npx wrangler pages deploy dist --project-name jichangip-blog
```

首次运行会要求登录（`npx wrangler login`）。

## 三、环境变量

### 构建时公开变量（Pages → 设置 → 环境变量，类型“纯文本”）

| 变量 | 必需 | 说明 |
|---|---|---|
| `PUBLIC_CONTACT_EMAIL` | 否 | 覆盖默认公开邮箱 kelvin1wong@proton.me（站长 2026-12-08 提供）；一般无需设置 |
| `PUBLIC_IPV4_PROBE_URL` / `PUBLIC_IPV6_PROBE_URL` | 否 | 单栈探针 |
| `PUBLIC_EXIT_PROBE_URLS` | 否 | 额外出口探针 |
| `PUBLIC_DNS_PROBE_DOMAIN` | 否 | DNS 检测域名 |
| `PUBLIC_STUN_URL` | 否 | 默认 `stun:stun.cloudflare.com:3478` |
| `INDEXNOW_KEY` | 建议 | 生成 `/<key>.txt` 验证文件 |

修改公开变量后需要**重新构建**才会生效。

### 运行时密钥（类型“加密”，或命令行）

```powershell
npx wrangler pages secret put IP_HASH_SALT --project-name jichangip-blog
```

同样方式设置（按需）：`IPINFO_TOKEN`、`MAXMIND_ACCOUNT_ID`、`MAXMIND_LICENSE_KEY`、`ABUSEIPDB_API_KEY`、`SPAMHAUS_DQS_KEY`、`DNSBL_ZONES`、`DNS_PROBE_RESULTS_URL`、`DNS_PROBE_RESULTS_TOKEN`。

`IP_HASH_SALT` 必须设置为随机长字符串（例如 32 字节随机数的十六进制）。

`wrangler.toml` 中的 `[vars]` 已提供 `SITE_ORIGIN`、`ALLOWED_ORIGINS`、`SCORING_VERSION`。

### 可选：Workers KV

用于跨实例缓存 Tor 出口列表：

```powershell
npx wrangler kv namespace create IP_CACHE
```

把返回的 id 填入 `wrangler.toml` 中被注释的 `[[kv_namespaces]]`（binding `IP_CACHE`）并取消注释，或在 Pages → 设置 → 函数 → KV 命名空间绑定中添加。

## 四、自定义域名

1. Pages 项目 → 自定义域 → 添加 `jichangip.blog`（Cloudflare 会自动创建 DNS 记录与证书）。
2. 同时添加 `www.jichangip.blog`，然后建立 **www → 根域 301 重定向**：
   - 规则 → 重定向规则 → 新建
   - 条件：`http.host eq "www.jichangip.blog"`
   - 动作：动态重定向，表达式 `concat("https://jichangip.blog", http.request.uri.path)`，保留查询字符串，状态码 301
3. SSL/TLS：模式“完全（严格）”，开启“始终使用 HTTPS”。
4. `*.pages.dev` 预览地址：站点的 canonical 全部指向 `https://jichangip.blog/`，不会与正式域名竞争；如需进一步避免收录，可在 Pages → 设置中为预览部署启用访问控制。

## 五、安全设置

- 在 安全性 → WAF → 速率限制规则 中添加 [PRIVACY-AND-SECURITY.md](PRIVACY-AND-SECURITY.md) 列出的规则（应用层限流只在单实例内生效）。
- `public/_headers` 已设置 CSP、HSTS 等响应头；部署后用浏览器开发者工具确认响应头生效。
- 不要开启会改写 HTML 并注入脚本的功能（如 Rocket Loader、部分 Zaraz 配置），否则会被 CSP 拦截。

## 六、部署后验证清单

```powershell
curl.exe -sI https://jichangip.blog/
```

```powershell
curl.exe -s https://jichangip.blog/api/ip/current
```

- [ ] 首页、/ip-check/ 返回 200，响应头含 CSP 与 HSTS
- [ ] `/api/ip/current` 返回你的真实公网地址与 `edge.asn / edge.country`
- [ ] 在 /ip-check/ 勾选授权并检测：已配置的数据源显示“检测通过”或真实结果，未配置的显示“数据源未配置”
- [ ] 手动查询 `10.0.0.1` 被拦截，`1.1.1.1` 返回 APNIC RDAP
- [ ] `https://www.jichangip.blog/xxx/` 301 到 `https://jichangip.blog/xxx/`
- [ ] `/robots.txt`、`/sitemap.xml` 可访问；设置了 `INDEXNOW_KEY` 时 `/<key>.txt` 返回密钥
- [ ] 浏览器控制台无 CSP 报错

## 七、单栈探针与 DNS 设施

见 [API-PROVIDER-SETUP.md](API-PROVIDER-SETUP.md) 的“需要自建的检测设施”。部署后把地址写入对应 `PUBLIC_*` 变量并重新构建。
