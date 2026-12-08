# Bing 提交指南

> 以下步骤**尚未实际执行**（站点尚未部署）。Bing Webmaster Tools 的菜单名称可能变化，以其官方帮助为准。

## 一、站点已具备的条件

| 项目 | 状态 |
|---|---|
| `robots.txt` | 与规范完全一致；屏蔽 `/api/`、`/admin/`、`/preview/`，声明 sitemap |
| `sitemap.xml` | 76 个 URL，lastmod 取自内容真实更新日期（不在构建时批量刷新），不含 noindex 页面与 API |
| canonical | 每页指向 `https://jichangip.blog` + 自身路径（带结尾斜杠） |
| 结构化数据 | WebSite、Organization、Person、BreadcrumbList、Article、FAQPage、CollectionPage、WebApplication；**不含** Review / AggregateRating |
| Open Graph / Twitter Card | 全站，默认图片 `og-default.png`（1200×630） |
| 静态正文 | 全部页面正文为服务端静态 HTML，不依赖 JS 渲染 |
| API | 响应头 `X-Robots-Tag: noindex` |
| IndexNow | `scripts/indexnow.mjs`，只提交新增或变化的 URL |

`npm run audit:seo` 会在每次构建后检查以上大部分项目。

## 二、验证站点所有权

1. 打开 Bing Webmaster Tools，用微软账户登录。
2. 推荐方式：**从 Google Search Console 导入**（如已验证），或选择“添加站点”手动添加 `https://jichangip.blog/`。
3. 手动验证三选一：
   - **DNS（推荐）**：在 Cloudflare DNS 中添加 Bing 提供的 CNAME 记录（设为“仅 DNS”）。
   - **XML 文件**：把 `BingSiteAuth.xml` 放入 `public/`，重新构建部署。
   - **Meta 标签**：在 `src/layouts/Base.astro` 的 `<head>` 中加入 `<meta name="msvalidate.01" content="...">`。

## 三、提交 sitemap

站点 → Sitemaps → 提交 `https://jichangip.blog/sitemap.xml`。之后查看“已发现的 URL”数量应为 76（随内容增加而变化）。

## 四、启用 IndexNow

1. 生成一个密钥（8–128 位字母数字），例如：

```powershell
[guid]::NewGuid().ToString('N')
```

2. 在 Cloudflare Pages 构建环境变量中设置 `INDEXNOW_KEY`，重新部署。确认 `https://jichangip.blog/<key>.txt` 返回该密钥。
3. 首次全量提交：

```powershell
$env:INDEXNOW_KEY='<key>'; npm run build; npm run indexnow -- --all
```

4. 之后每次内容更新并部署后：

```powershell
$env:INDEXNOW_KEY='<key>'; npm run build; npm run indexnow
```

脚本对比 `data/indexnow-state.json` 中上次成功提交的 lastmod，只提交新增或变化的 URL；先用 `--dry-run` 预览。IndexNow 返回 200/202 才更新基准文件，请把该文件提交到仓库。

注意：只有真实修改了内容时才更新 lastmod（文章与知识页的 `updated` 字段、`src/pages/sitemap.xml.ts` 中的 `STATIC_PAGES`），不要为了触发抓取而刷新日期。

## 五、提交后检查

- **URL 检查**：对首页、/ip-check/、/ip-purity/ 逐一检查，确认可抓取、canonical 正确。
- **网站扫描（Site Scan）**：运行一次，处理报告中的错误。
- **SEO 报告**：关注重复标题、缺少描述、H1 问题（构建时审计已覆盖，用于交叉确认）。
- **抓取控制**：保持默认即可。

## 六、内容维护建议

- 新内容优先进入已有意图页面（见 [SEO-KEYWORD-MAP.md](SEO-KEYWORD-MAP.md)），不要为关键词变体新建页面。
- 新增检测报告后重新导入、构建、运行 `npm run audit:seo`，再运行 IndexNow。
- 不承诺具体排名；以抓取覆盖、展示量与点击量作为观察指标。
