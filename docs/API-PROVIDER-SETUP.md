# 数据源配置

所有第三方调用都在服务端（Pages Functions）进行，经过 `safeFetch`：固定域名白名单、仅 `https:443`、禁止 URL 内凭据、手动跟随重定向且逐跳校验、超时。密钥只放在 Pages 的加密环境变量或本地 `.dev.vars` 中，永远不会出现在前端代码或 API 响应里。

未配置的数据源在界面上显示“数据源未配置”，对应维度不计入覆盖率，**不会**被当作零风险。

## 一览

| 数据源 | 需要密钥 | 环境变量 | 提供的信号 | 本地验证情况 |
|---|---|---|---|---|
| Cloudflare 边缘信息 | 否 | — | 访问者地址、ASN、国家/地区/城市（仅真实检测模式） | 已验证（wrangler 本地模拟） |
| IANA RDAP Bootstrap + RIR | 否 | `ENABLE_RDAP` | 注册机构、网段、注册组织、注册国家 | 已验证（1.1.1.1 → APNIC 1.1.1.0/24） |
| Tor Project 出口列表 | 否 | `ENABLE_TOR_LIST`，可选 KV `IP_CACHE` | Tor 出口（仅 IPv4） | 已验证（列表 1281 条） |
| IPinfo | 是 | `IPINFO_TOKEN` | 定位、ASN、隐私检测（VPN/代理/Tor/中继/托管，取决于套餐） | 未验证（无密钥） |
| MaxMind GeoLite / GeoIP2 Web 服务 | 是 | `MAXMIND_ACCOUNT_ID`、`MAXMIND_LICENSE_KEY`、`MAXMIND_SERVICE` | 定位、ASN、用户类型 | 未验证（无密钥） |
| AbuseIPDB | 是 | `ABUSEIPDB_API_KEY` | 90 天滥用置信度、举报数、使用类型、isTor | 未验证（无密钥） |
| Spamhaus DQS | 是 | `SPAMHAUS_DQS_KEY` | ZEN 黑名单 | 未验证（无密钥） |
| 其他 DNSBL | 视名单而定 | `DNSBL_ZONES` | 黑名单 | 未验证 |

## 申请与设置

### IPinfo

1. 在 ipinfo.io 注册并取得 Token。免费套餐通常不含隐私检测字段；需要 VPN/代理/托管分类时要选择包含 privacy 的套餐（以官方说明为准）。
2. `npx wrangler pages secret put IPINFO_TOKEN`
3. 请求：`https://ipinfo.io/<ip>/json`，`Authorization: Bearer <token>`，超时 4 秒。

### MaxMind

1. 注册 MaxMind 账户，生成 License Key。GeoLite Web 服务免费但有每日次数限制；付费 GeoIP2 精度更高。
2. 设置 `MAXMIND_ACCOUNT_ID`、`MAXMIND_LICENSE_KEY`；`MAXMIND_SERVICE` 为 `geolite`（默认，`geolite.info`）或 `geoip2`（`geoip.maxmind.com`）。
3. 请求：`/geoip/v2.1/city/<ip>`，HTTP Basic 认证。

### AbuseIPDB

1. 注册并在账户中创建 API Key（免费套餐有每日次数限制）。
2. 设置 `ABUSEIPDB_API_KEY`。
3. 请求：`/api/v2/check?ipAddress=<ip>&maxAgeInDays=90`。

### DNSBL（黑名单）

本站只查询**你有合法查询权限**的名单。Spamhaus 公共镜像不允许通过公共 DNS 解析器（包括 Cloudflare DoH）查询，因此必须使用 Spamhaus Data Query Service（DQS）密钥：

- `SPAMHAUS_DQS_KEY=<key>` → 查询 `<反转IP>.<key>.zen.dq.spamhaus.net`
- `DNSBL_ZONES=名称=zone,名称=zone` → 其他名单（请确认其使用条款允许经公共 DoH 查询）

查询经 Cloudflare DoH（`cloudflare-dns.com/dns-query`，JSON）进行。返回 `127.255.255.x` 表示查询被名单拒绝，按“错误”处理而不是“未命中”。

### Tor 出口列表

默认开启，从 `check.torproject.org/torbulkexitlist` 拉取，内存缓存 30 分钟。绑定 Workers KV（`IP_CACHE`）后可跨实例共享缓存：

```toml
[[kv_namespaces]]
binding = "IP_CACHE"
id = "<your-kv-namespace-id>"
```

### RDAP

默认开启。先从 `data.iana.org/rdap/ipv4.json` / `ipv6.json` 取 bootstrap（缓存 24 小时），按最长前缀匹配找到对应 RIR（ARIN、RIPE、APNIC、LACNIC、AFRINIC），只访问白名单内的 RDAP 服务器。

## 需要自建的检测设施

以下功能无法用第三方 API 替代，需要站长部署；未部署时对应检测项显示“数据源未配置”。

### IPv4 / IPv6 单栈探针

需要两个主机名：一个**只有 A 记录**、一个**只有 AAAA 记录**，分别返回观察到的地址：

```json
{ "ok": true, "ip": "203.0.113.5", "family": 4, "country": "JP" }
```

本项目的 `/api/network/ipv4`、`/api/network/ipv6` 就是这个接口，并带 `familyMismatch` 自检。注意：Cloudflare 代理（橙色云）的主机名默认同时返回 A 和 AAAA（IPv6 兼容性是全区设置），所以单栈探针通常需要部署在**不经 Cloudflare 代理**的主机上（例如一台小型 VPS，DNS 记录设为仅 DNS），或在一个关闭了 IPv6 兼容性的独立区域上。探针响应需对 `https://jichangip.blog` 开放 CORS。

配置：`PUBLIC_IPV4_PROBE_URL`、`PUBLIC_IPV6_PROBE_URL`（构建时变量）。

### 多出口一致性探针

在不同主机名 / 不同网络上部署返回 `{"ip": "..."}` 的端点（可直接复用 `/api/network/exit`），写入 `PUBLIC_EXIT_PROBE_URLS`（逗号分隔）。

### DNS 检测设施

需要一个自建权威 DNS：

1. 为 `PUBLIC_DNS_PROBE_DOMAIN`（例如 `dns.example.net`）配置 NS 委派到你的权威服务器，并对 `*.dns.example.net` 返回一个可达的 HTTPS 地址。
2. 权威服务器记录每个查询的 token（子域第一段）与发起查询的解析器 IP。
3. 提供结果接口 `GET {DNS_PROBE_RESULTS_URL}?token=<token>`（Bearer `DNS_PROBE_RESULTS_TOKEN`），返回：

```json
{ "resolvers": [ { "ip": "198.51.100.53", "country": "JP", "asn": 13335, "org": "Example" } ] }
```

浏览器触发 `https://<token>.<domain>/` 的解析，约 1.5 秒后由 `/api/network/dns` 取回结果；服务端会再次校验每个解析器地址必须是公网地址。

## 限额与缓存

- 情报结果在边缘缓存 30 分钟，缓存键为加盐哈希，缓存体中不保存明文 IP。
- 应用层限流：真实检测 6 次/分钟、手动查询 10 次/分钟、延迟 60 次/分钟（单实例内存计数，生产环境请叠加 Cloudflare WAF 速率限制规则，见 [PRIVACY-AND-SECURITY.md](PRIVACY-AND-SECURITY.md)）。
- `/api/providers/status` 只返回各数据源是否已配置，不返回任何密钥。
