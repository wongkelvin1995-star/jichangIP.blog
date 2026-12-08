# 内容写作规范（机场 IP / jichangip.blog）

本文件是本站所有原创文章与知识页面的写作规范，供编辑及协作者使用。

## 站点与作者

- 网站：机场 IP（Airport IP），https://jichangip.blog/
- 作者编辑：凯文（frontmatter 中写 `author: kevin`）
- 语言：简体中文，专业、克制、可核查的技术研究语气，不使用营销腔。
- 当前日期：2026-12-08。新文章 `published` 与 `updated` 均写 `2026-12-08`；扩写已有文章时保留原 `published`，`updated` 改为 `2026-12-08`。
- 编辑凯文：31 岁，生活在广东广州，是本站编辑与维护者。文章中**不得**编造凯文的具体使用经历、测速、购买或检测案例；研究事实、个人体验、服务商说明必须明确区分。

## 绝对禁止

1. 虚构作者经历、购买经历、用户评价、检测案例、测试数据、截图或统计数字。
   - 可以写“读者可以这样核查……”，不能写“我测试了某机场发现……”。
   - 举例 IP 只能使用 IANA 文档地址：`192.0.2.0/24`、`198.51.100.0/24`、`203.0.113.0/24`、`2001:db8::/32`。
2. 不点名推荐、贬低任何具体机场品牌；不写价格、优惠码。
3. 不承诺：“100% 防封号”“永久解锁”“任意账号稳定使用”“所有 AI 工具均可使用”“纯净度高就安全/不会被封”。
4. 不提供：浏览器指纹伪造、自动化痕迹隐藏、平台风控规避、账号限制绕过、规避地区限制的方法。
5. 不复制 cdnping.org、ippure.com 或任何网站的原文；描述 IPPure 时只陈述可公开核实的事实，并说明本站不是 IPPure 官方网站。
6. 不堆砌关键词；标题中同一关键词只出现一次。
7. 不编造链接。`sources` 里的 URL 必须真实存在（尽量用 WebFetch 打开确认）；优先用官方文档、RFC、RIR、IANA、平台帮助中心、官方状态页。无法确认的链接不要写。

## 必须表达的核心观点（按主题相关时）

- IP 信誉 / 纯净度只是网络环境评价的一部分，不等同于账号安全、匿名安全、平台解封或网站必然可访问。用户需遵守目标平台的服务条款、支持地区及使用要求。
- 不同检测工具的数据库、更新频率、评分模型不同，分数不可直接横向比较；多个数据库可能共享上游数据，不能视为完全独立证据。
- 缺失数据不等于零风险；未知、超时、未配置不能视为通过。
- DNS 服务器位置不同不一定表示泄漏；WebRTC 未返回公网候选地址不一定表示不存在泄漏。
- 注册国家与地理位置一致不能单独证明 IP 属于原生住宅网络。
- 托管 / VPN / Tor 相关标记有正当用途，不能直接等同于欺诈或恶意。
- 机场某个节点的一次高分测试不能代表整个品牌所有节点。

## 本站可链接的内部 URL（只能使用这些）

| URL | 内容 |
|---|---|
| `/ip-check/` | 本站 IP 检测工具（出口 IP、ASN、RDAP、信誉、DNS、WebRTC 等 16 项） |
| `/ip-purity/` | IP 纯净度研究（评分区间解读） |
| `/ip-purity/simulator/` | IP 信誉评分模拟实验室 |
| `/airport-ip/` | 机场 IP 研究档案 |
| `/airport-ip-recommendation/` | 机场 IP 推荐（站长使用体验推荐名单与依据） |
| `/airport-ip/reports/` | 站长实测记录 |
| `/airport-ip/compare/` | 机场出口 IP 对比表 |
| `/methodology/` | 本站检测与评分方法 |
| `/tools/` `/tools/ippure/` `/tools/dns-leak/` `/tools/webrtc/` `/tools/asn/` | 工具页 |
| `/knowledge/native-ip/` `/knowledge/broadcast-ip/` `/knowledge/residential-ip/` `/knowledge/datacenter-ip/` `/knowledge/dedicated-ip/` `/knowledge/shared-ip/` `/knowledge/ip-reputation/` | 知识百科 |
| `/network-lab/ai-connectivity/` `/network-lab/social-media/` `/network-lab/exit-consistency/` `/network-lab/ipv4-ipv6/` | 网络实验室 |
| `/blog/<slug>/` | 文章（slug 见下表） |
| `/editorial-policy/` `/disclosure/` `/privacy/` | 政策页 |

### 文章 slug

| 序号 | slug | 标题 |
|---|---|---|
| 01 | what-is-ip-purity | 什么是 IP 纯净度？从网络信誉认识你的出口 IP |
| 02 | ip-purity-score-guide | IP 纯净度多少算好？如何正确理解检测评分 |
| 03 | ippure-guide | IPPURE 使用指南：如何看懂 IP 检测结果 |
| 04 | why-ip-scores-differ | 为什么同一个 IP 在不同检测网站的评分不一样？ |
| 05 | airport-ip-check-guide | 机场 IP 检测完整指南：从出口地址到网络信誉 |
| 06 | native-ip-vs-broadcast-ip | 原生 IP 与广播 IP 有什么区别？如何核查 |
| 07 | residential-datacenter-mobile-ip | 住宅 IP、机房 IP 与移动网络 IP 的区别 |
| 08 | dedicated-vs-shared-ip | 独享 IP 和共享 IP：哪一种更适合你的网络需求 |
| 09 | ai-tools-connection-troubleshooting | AI 工具网络连接异常：如何区分本地网络与服务端问题 |
| 10 | dns-leak-vs-webrtc-leak | DNS 泄漏与 WebRTC 泄漏分别是什么 |
| 11 | how-to-choose-high-purity-airport | 高纯净度机场如何选择？从真实样本建立判断依据 |
| 12 | social-media-cross-border-network | 自媒体与跨境办公的网络环境：稳定性、IP 属性与服务条件 |

## 本站评分模型（写作时引用须一致）

- IP 信誉评分 = max(0, 100 − 已核实风险扣分)。四个维度最大扣分：历史滥用信誉 35、代理及匿名网络 30、托管网络 15、黑名单 20。
- 数据覆盖率 < 70% 不显示数值评分；70%–99% 显示暂定评分与可能区间；缺失数据不计为零风险。
- 展示等级：95–100 已检查范围内风险信号很少；85–94 风险信号较少；70–84 存在需要关注的信号；50–69 存在较多风险信号；0–49 存在较强风险信号。
- 环境一致性评分独立于信誉评分：多出口 25%、DNS 25%、WebRTC 20%、IPv4/IPv6 15%、多库定位 15%；不可检测项不计为通过。
- 评分是本站初始研究模型，不是国际标准，未经实测校准，不能预测账号风险或平台访问结果。

## Markdown 格式

- 正文从 `## ` 开始（H1 由模板输出，正文不得出现 `# `）。
- 结构化 H2 / H3，段落短，适当使用列表和表格（表格不超过 4 列，便于移动端）。
- 正文末尾必须有 `## 研究限制与说明` 一节。
- 不需要在正文写“相关文章”“数据来源”“作者”——模板会根据 frontmatter 自动生成。
- 全角中文标点；中英文、数字之间加空格。

## 专题文章（第二版，2026-12-08 起生效）

| 专题 | slug | 标题（frontmatter `title` 必须一字不差） |
|---|---|---|
| 01 | what-is-airport-ip（新） | 机场IP是什么？深入了解机场出口IP、节点与网络连接原理 |
| 02 | what-is-ip-purity | IP纯净度是什么？机场IP信誉评分与风险检测完整指南 |
| 03 | how-to-choose-high-purity-airport | 机场IP推荐指南：如何判断机场出口IP的实际网络质量？ |
| 04 | ippure-guide | IPPURE检测结果怎么看？IP纯净度与网络属性查询指南 |
| 05 | airport-ip-check-guide | 机场IP检测教程：如何查询出口IP、ASN、运营商与IP类型？ |
| 06 | native-ip-vs-broadcast-ip | 原生IP是什么？机场原生IP与广播IP的区别及核查方法 |
| 07 | dedicated-vs-shared-ip | 独享IP机场和共享IP机场有什么区别？网络使用体验分析 |
| 08 | residential-datacenter-mobile-ip | 住宅IP与机房IP有什么区别？机场IP类型与网络属性研究 |
| 09 | airport-ip-regions（新） | 香港、日本、新加坡与美国机场出口IP有什么区别？ |
| 10 | ai-tools-connection-troubleshooting | AI工具的网络连接质量：IP信誉、支持地区与连接故障研究 |
| 11 | social-media-cross-border-network | 自媒体网络环境研究：IP属性、出口稳定性与上传连接质量 |
| 12 | why-airport-ip-changes（新） | 机场IP为什么会变化？出口IP不一致、DNS与IPv6问题解读 |

未列出的文章（ip-purity-score-guide、why-ip-scores-differ、dns-leak-vs-webrtc-leak）保持不变，仍可链接。

要求：
- 正文 1500–1800 个汉字（只数 CJK 汉字，不含 frontmatter）。统计命令：
  `node -e "const t=require('fs').readFileSync(process.argv[1],'utf8').split(/^---$/m).slice(2).join('');console.log((t.match(/[一-鿿]/g)||[]).length)" <文件>`
- `summary` 150–250 个汉字（首页专题卡片展示）；`description` 40–160 字符，各文章不重复。
- 标题中的关键词只在标题出现一次；正文自然使用核心关键词，不堆砌。
- 扩写已有文章：保留其中仍然准确的内容与 sources，补充新标题要求的小节；不要改 slug。
- 末尾保留 `## 研究限制与说明`。
