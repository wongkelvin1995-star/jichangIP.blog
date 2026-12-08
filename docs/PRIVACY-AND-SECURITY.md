# 隐私与安全

## 隐私

| 做法 | 实现位置 |
|---|---|
| 检测由用户手动启动，页面加载时不自动检测 | `src/lib/client/dashboard.ts` |
| 把 IP 发送给第三方信誉库之前必须勾选同意；不勾选只执行本站端点与本地检查 | 仪表盘授权框；`/api/ip/intelligence` 需要 `consent=1`，`/api/ip/lookup` 需要 `consent: true` |
| 服务连通性（浏览器请求第三方 favicon）同样需要授权，`credentials: 'omit'`，不读取响应内容 | `src/lib/client/checks.ts` |
| WebRTC 候选地址只在浏览器本地比较，不上传 | `src/lib/client/checks.ts`、工具页 |
| 不建立与身份关联的检测历史；没有数据库、没有账户 | — |
| 导出报告默认脱敏（IPv4 `a.b.*.*`，IPv6 前 3 段 + `:****:****`），勾选后才包含完整 IP | `src/lib/client/report.ts` |
| 页面提供“隐藏 IP”按钮，适合截图分享 | 仪表盘 |
| 手动查询用 POST，查询目标不出现在 URL 和访问日志中 | `/api/ip/lookup` |
| 服务端日志通过 `logSafe` 自动把 IP 字段替换为脱敏值 | `src/lib/server/api.ts` |
| 边缘缓存键是加盐 SHA-256 哈希；缓存体中的 `subject.ip` 置空，读取时再还原 | `src/lib/server/intel-handler.ts` |
| API 响应 `Cache-Control: private, no-store`，不进入共享缓存 | `json()` |
| 不使用第三方统计或广告脚本；不设置 Cookie | — |

## 安全

### SSRF 与开放代理防护

- 手动查询的目标地址在浏览器和服务端两次校验：拒绝私有、回环、CGNAT（100.64/10）、链路本地、文档示例、基准测试、组播、保留地址；IPv6 只接受 2000::/3 中的全球单播并排除 2001::/23、2001:db8::/32、2002::/16、3fff::/20；`::ffff:` 映射地址按 IPv4 处理。
- 服务端从不“抓取用户给出的 URL”：用户输入只作为 IP 参数拼入固定的数据源地址。
- `safeFetch` 只访问白名单域名，只允许 `https` 且端口 443，禁止 URL 内凭据，重定向手动跟随（最多数跳）并逐跳重新校验白名单，所有请求有超时。
- DNS 设施返回的解析器地址同样经过公网校验后才返回给浏览器。

### 请求控制

- CORS：只对 `ALLOWED_ORIGINS` 中的来源（以及本地开发地址）返回允许头。
- `/api/ip/lookup`、`/api/network/dns` 校验 `Origin`，跨站来源返回 403。
- 请求体上限 2 KB；非 JSON 拒绝。
- 应用层限流：真实检测 6 次/分钟、手动查询 10 次/分钟、延迟测量 60 次/分钟，限流键为加盐哈希。

**限制：** 应用层限流计数保存在单个 Workers 实例的内存中，不同实例之间不共享。生产环境请在 Cloudflare 控制台添加 WAF 速率限制规则，例如：

| 规则 | 表达式 | 阈值 | 动作 |
|---|---|---|---|
| 手动查询 | `http.request.uri.path eq "/api/ip/lookup"` | 每 IP 10 次 / 60 秒 | 阻止 60 秒 |
| 情报查询 | `http.request.uri.path eq "/api/ip/intelligence"` | 每 IP 10 次 / 60 秒 | 阻止 60 秒 |
| 全部 API | `starts_with(http.request.uri.path, "/api/")` | 每 IP 120 次 / 60 秒 | 托管质询 |

### 响应头（`public/_headers`）

- `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`
  - 脚本全部外链（`vite.build.assetsInlineLimit: 0`），页面中没有内联脚本和内联事件处理器（端到端测试会捕获 CSP 报错）。
  - `connect-src https:` 是为了单栈探针、额外出口探针和连通性检测；JSON-LD 是数据块，不受 `script-src` 限制。
- `Strict-Transport-Security`、`X-Content-Type-Options: nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: strict-origin-when-cross-origin`、`Permissions-Policy`（关闭摄像头、麦克风、定位、支付、USB）。

### 密钥

- 密钥只存在于服务端环境变量；`.env`、`.dev.vars` 已在 `.gitignore` 中。
- 前端只注入 `PUBLIC_*` 变量（探针地址、STUN 地址、联系邮箱），都不是密钥。
- `/api/providers/status` 只返回“已配置 / 未配置”。

### 不做的事

本站不提供浏览器指纹伪造、自动化痕迹隐藏、平台风控规避或账号限制绕过功能，也不调用任何第三方网站的私有接口。

## 尚未验证

- 生产环境中 Cloudflare 的真实 `request.cf` 字段、边缘缓存行为与多实例限流效果（本地只在 wrangler 模拟环境中验证）。
- 已配置第三方密钥后的真实请求与错误处理（当前没有密钥）。
