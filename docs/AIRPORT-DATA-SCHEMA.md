# 机场数据结构

## 数据流

```text
data/airport-sources/*.md   站长提供的原始资料（只读）
        │  npm run import:airports（scripts/import-airports.mjs）
        ▼
src/content/airports/<slug>.md   品牌档案
src/content/reports/<slug>.md    编辑实测记录
data/import-summary.json         导入统计
        │  astro build（src/content.config.ts 用 Zod 校验）
        ▼
/airport-ip/<slug>/  /airport-ip/reports/<slug>/  /airport-ip/compare/
```

重新导入会覆盖 `src/content/airports/` 与 `src/content/reports/`，请不要手工修改这两个目录，应修改源 MD 后重新导入。

## 导入规则

1. 只读取实际存在的文件，资料中没有的字段写 `null`，不补写、不推测。
2. 品牌自述、品牌口号、“原生 IP / 住宅 IP”宣称等一律标注为**官方声明**，与实测分开展示。
3. 第十节“测试记录”按【】拆块：
   - 来源为“站长实测 / 站长提供” → 生成实测报告（`verification: editor-tested`）
   - 来源为“品牌方提供” → 只在品牌档案中以“官方声明”展示，不生成报告
   - 内容为“待补充”或来源不明 → 跳过并记录到 `import-summary.json` 的 `warnings`
4. 资料中基于单次快照推断的“推荐主力时段 / 适合人群 / 使用建议 / 网络时段”不收录。
5. 日期区间保留为“X 至 Y”；报告 slug 使用起始日期。
6. 品牌名 → slug 的映射在脚本的 `SLUGS` 表中维护；新增品牌必须先加映射。

## airports 集合字段

| 字段 | 类型 | 说明 |
|---|---|---|
| slug | string | URL 标识 |
| name / englishName | string / string\|null | 品牌名 |
| listOrder | number | 资料中的顺序（不是排名） |
| officialUrl / affiliateUrl | url\|null | 官网 / 推广链接（推广链接页面上以 `rel="sponsored nofollow"` 输出并披露） |
| couponCode / couponDiscount | string\|null | 资料中的优惠码 |
| regions / nodeCount / lineType / protocol / devices / platforms / entryPrice | string\|number\|null | 官方资料 |
| brandIpClaim | string\|null | 品牌对 IP 属性的宣称（官方声明） |
| profileStatus | 核实状态 | 档案资料的核实状态 |
| ipTestStatus | 核实状态 | 出口 IP 的实测状态 |
| commercialRelationship | string\|null | 商业关系披露 |
| sourceFile / sourceUpdated | string / date | 资料来源文件与更新日期（sitemap lastmod 使用此日期） |
| ipSampleCount | number | 出口 IP 样本数 |
| testDates | string[] | 有实测记录的日期 |
| reportSlugs | string[] | 关联报告 |

核实状态（8 种）：`editor-tested` 编辑实测、`official-verified` 官方资料已核实、`official-claim` 官方声明、`user-submitted` 用户提交、`third-party` 第三方公开资料、`pending` 待核实、`expired` 资料已过期、`conflict` 存在资料冲突。

## reports 集合字段

| 字段 | 说明 |
|---|---|
| slug / title / brandSlug / brandName | |
| kind | `exit-ip-sample` 出口 IP 样本、`latency-snapshot` 节点延迟快照、`speed-test` 分地区测速 |
| testDate / testWindow | 测试日期（可为区间）与时段 |
| tool / node / exitRegion / asn / operator | 资料中记录的测试工具、节点与出口信息 |
| ipMasked | 脱敏后的出口地址（资料未提供则为 null） |
| ipType / reputationScore | 资料未提供时为 null，页面显示“未记录”，不推测 |
| verification | 核实状态 |
| screenshots | 截图路径（当前资料没有截图，为空） |
| sourceFile | 来源文件 |

## 推荐资格（编辑规则 V1.0，`src/lib/airports.ts`）

一个品牌只有同时满足以下条件，才可在页面上标为“符合推荐资格”：

- 至少 3 个可区分的未过期出口 IP 样本（节点 + ASN + 地区去重）
- 至少覆盖 2 个检测日期
- 每个样本都记录了信誉评分及其数据来源
- 公开样本数量与测试时间
- 公开商业关系

样本超过 90 天视为过期并降级展示。当前导入的资料中**没有品牌满足这些条件**（每个品牌最多 1 个出口样本，且样本未记录信誉评分），因此页面上没有任何品牌被标为符合推荐资格。

## 新增资料的格式建议

在源 MD 的测试记录中，每条实测尽量包含：测试日期与时段、工具、节点名、出口地区、ASN、运营商、脱敏 IP、IP 类型来源、信誉评分及数据源、截图文件名。截图放在 `public/reports/<slug>/` 并在 `screenshots` 中引用。

## 推荐资料（V2.0）：data/airport-editorial-*.json

每个品牌一条，由 `src/lib/recommendation.ts` 读取并与 `src/content/airports` 按 slug 合并（排名必须等于 MD 序号 `listOrder`，否则构建失败）。

| 字段 | 说明 |
|---|---|
| `rank` | 站长在 MD 中设置的推荐序号 |
| `positioning` / `reasons` | 只依据 MD 内容的品牌定位与推荐理由 |
| `lowestPlan` | 常规最低套餐：`plan`、`traffic`、`price`、`period`、`sourceLine`（MD 原句，可核查） |
| `annualPlan` | 最低年付套餐：`annualTotal` 为年付实际总价；页面显示 `annualTotal / 12` 保留两位小数，标注“年付折算月价”，无资料时显示“暂无年付资料” |
| `promoNote` | 限时促销与优惠码说明，与常规价格分开展示 |
| `intro` | 200–350 字独立介绍 |
| `experienceScore` | 可选；只有站长确认分值时填写。缺失时页面显示“待补充评分”，不会自动生成 |

品牌体验评分维度与权重：稳定性 25%、速度 20%、节点地区 15%、IP 属性 20%、价格 10%、客户端 10%。每个维度的证据状态（有站长实测 / 仅品牌资料 / 资料不足）由 `dimensionEvidence()` 根据实测记录自动判断。
