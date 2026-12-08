import { test, expect, type Page } from '@playwright/test';

const KEY_PAGES = [
  '/',
  '/ip-check/',
  '/ip-purity/',
  '/ip-purity/simulator/',
  '/airport-ip-recommendation/',
  '/airport-ip/',
  '/airport-ip/lingdongyun/',
  '/airport-ip/reports/',
  '/airport-ip/reports/lingdongyun-2026-11-10-exit-ip/',
  '/airport-ip/compare/',
  '/tools/',
  '/tools/webrtc/',
  '/tools/dns-leak/',
  '/tools/asn/',
  '/knowledge/',
  '/network-lab/',
  '/blog/',
  '/blog/what-is-ip-purity/',
  '/methodology/',
  '/about/',
  '/author/kevin/',
  '/privacy/',
  '/contact/',
];

const WIDTHS = [320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920];

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  return errors;
}

test.describe('页面加载', () => {
  for (const path of KEY_PAGES) {
    test(`${path} 返回 200、只有一个 H1、没有脚本错误`, async ({ page }) => {
      const errors = collectErrors(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      await expect(page.locator('h1')).toHaveCount(1);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `https://jichangip.blog${path}`);
      expect(errors).toEqual([]);
    });
  }

  test('未知路径返回 404 页面', async ({ page }) => {
    const res = await page.goto('/this-page-does-not-exist/');
    expect(res?.status()).toBe(404);
  });
});

test.describe('响应式：没有横向溢出', () => {
  for (const width of WIDTHS) {
    test(`${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const problems: string[] = [];
      for (const path of KEY_PAGES) {
        await page.goto(path);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (overflow > 1) problems.push(`${path} 溢出 ${overflow}px`);
      }
      expect(problems).toEqual([]);
    });
  }
});

test.describe('IP 检测仪表盘', () => {
  test('真实检测：16 项全部结束，未知/未配置不计为通过', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/ip-check/');
    const dash = page.locator('[data-dashboard]').first();
    await dash.locator('[data-start]').click();
    await expect(dash.locator('[data-progress-text]')).toContainText('16/16', { timeout: 45_000 });
    const tasks = dash.locator('[data-tasks] .task');
    await expect(tasks).toHaveCount(16);
    // 不应有仍处于“等待检测 / 正在检测”的任务
    await expect(dash.locator('[data-tasks]')).not.toContainText('等待检测');
    await expect(dash.locator('[data-tasks]')).not.toContainText('正在检测');
    // 本地环境下出口为回环地址：出口任务不能是“检测通过”
    const exitTask = dash.locator('[data-task="exit"]');
    await expect(exitTask).not.toContainText('检测通过');
    // 未部署 DNS 设施时必须显示“数据源未配置”
    await expect(dash.locator('[data-task="dns"]')).toContainText('数据源未配置');
    expect(errors).toEqual([]);
  });

  test('手动查询：私有地址被浏览器端拦截', async ({ page }) => {
    await page.goto('/ip-check/');
    const dash = page.locator('[data-dashboard]').first();
    await dash.locator('[data-mode]').nth(1).click();
    await dash.locator('[data-lookup-input]').fill('10.0.0.1');
    await dash.locator('[data-start]').click();
    await expect(dash.locator('[data-lookup-msg]')).not.toBeEmpty();
    await expect(dash.locator('[data-progress-text]')).not.toContainText('16/16');
  });

  test('手动查询：公网地址返回 RDAP 结果（需要外网）', async ({ page }) => {
    await page.goto('/ip-check/');
    const dash = page.locator('[data-dashboard]').first();
    await dash.locator('[data-mode]').nth(1).click();
    await dash.locator('[data-lookup-input]').fill('1.1.1.1');
    await dash.locator('[data-consent]').check();
    await dash.locator('[data-start]').click();
    await expect(dash.locator('[data-progress-text]')).toContainText('16/16', { timeout: 30_000 });
    await expect(dash.locator('[data-task="rdap"]')).toContainText('APNIC');
    // 覆盖率不足时不显示数值评分
    await expect(dash.locator('[data-ring-rep]')).toContainText('—');
  });

  test('导出：默认隐藏完整 IP', async ({ page }) => {
    await page.goto('/ip-check/');
    const dash = page.locator('[data-dashboard]').first();
    await dash.locator('[data-mode]').nth(1).click();
    await dash.locator('[data-lookup-input]').fill('1.1.1.1');
    await dash.locator('[data-consent]').check();
    await dash.locator('[data-start]').click();
    await expect(dash.locator('[data-progress-text]')).toContainText('16/16', { timeout: 30_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), dash.locator('[data-export="json"]').click()]);
    const path = await download.path();
    const fs = await import('node:fs');
    const json = JSON.parse(fs.readFileSync(path!, 'utf8'));
    const text = JSON.stringify(json);
    expect(text).not.toContain('"1.1.1.1"');
    expect(text).toContain('1.1.*.*');
  });
});

test.describe('首页 V2 模块', () => {
  test('标题、H1、推荐排序、FAQ 与推广链接', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/');
    await expect(page).toHaveTitle('机场IP推荐｜机场IP纯净度检测、出口IP质量与机场评测');
    await expect(page.locator('h1')).toHaveText('机场 IP 推荐｜探索高质量机场出口 IP 与 IP 纯净度检测');
    // 推荐模块位于仪表盘之后、纯净度解读之前
    const order = await page.evaluate(() => {
      const top = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1;
      return [top('[data-dashboard]'), top('#recommend')];
    });
    expect(order[0]).toBeGreaterThan(0);
    expect(order[1]).toBeGreaterThan(order[0]!);
    const cards = page.locator('#recommend .rec-card');
    await expect(cards).toHaveCount(20);
    const ranks = await cards.locator('.rec-rank').allInnerTexts();
    expect(ranks.map((r) => parseInt(r.replace(/\D/g, ''), 10))).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    // 不得出现虚构评分
    await expect(page.locator('#recommend')).toContainText('待补充评分');
    // 推广链接必须带 sponsored
    const promo = page.locator('a', { hasText: '推广链接' });
    expect(await promo.count()).toBeGreaterThan(0);
    for (const rel of await promo.evaluateAll((as) => as.map((a) => a.getAttribute('rel') ?? ''))) expect(rel).toContain('sponsored');
    // FAQ：30 个，答案默认可见
    const faq = page.locator('.faq-item');
    await expect(faq).toHaveCount(30);
    await expect(faq.last().locator('p').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('情报接口失败时显示“数据暂不可用”，不填充任何数值', async ({ page }) => {
    // 本地出口为回环地址，自动模式不会调用情报接口；用手动查询模拟上游失败
    await page.route('**/api/ip/lookup', (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"ok":false,"error":{"code":"upstream","message":"上游数据源失败"}}' }));
    await page.goto('/ip-check/');
    const dash = page.locator('[data-dashboard]').first();
    await dash.locator('[data-mode]').nth(1).click();
    await dash.locator('[data-lookup-input]').fill('1.1.1.1');
    await dash.locator('[data-consent]').check();
    await dash.locator('[data-start]').click();
    await expect(dash.locator('[data-progress-text]')).toContainText('16/16', { timeout: 45_000 });
    await expect(dash.locator('[data-fields]')).toContainText('数据暂不可用');
    await expect(dash.locator('[data-ring-rep]')).toContainText('—');
  });
});

test.describe('机场 IP 推荐页', () => {
  test('对比表 20 行，地区筛选可用，评分不虚构', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/airport-ip-recommendation/');
    const rows = page.locator('.cmp-table tbody tr');
    await expect(rows).toHaveCount(20);
    await expect(page.locator('.evidence-table')).not.toContainText(/\b(9\d|100)\s*分/);
    await page.locator('[data-region-filter] [data-region="日本"]').click();
    const visible = await rows.evaluateAll((rs) => rs.filter((r) => !(r as HTMLElement).hidden).map((r) => (r as HTMLElement).dataset.regions ?? ''));
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThanOrEqual(20);
    for (const v of visible) expect(v).toContain('日本');
    await page.locator('[data-region-filter] [data-region=""]').click();
    await expect(rows.filter({ visible: true })).toHaveCount(20);
    expect(errors).toEqual([]);
  });
});

test.describe('联系我们页面', () => {
  test('公开邮箱、mailto、复制按钮、结构化数据', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const errors = collectErrors(page);
    await page.goto('/contact/');
    await expect(page).toHaveTitle('联系我们｜机场 IP 检测反馈与品牌合作 - 机场 IP');
    await expect(page.locator('h1')).toHaveText('联系我们｜机场 IP 读者交流与资料反馈中心');
    await expect(page.locator('main')).not.toContainText('尚未发布');
    await expect(page.getByRole('link', { name: '发送电子邮件' })).toHaveAttribute('href', 'mailto:kelvin1wong@proton.me');
    await page.getByRole('button', { name: '复制邮箱地址' }).click();
    await expect(page.locator('[data-copy-status]').first()).toContainText('已复制');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('kelvin1wong@proton.me');
    await page.getByRole('button', { name: '复制邮件模板' }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('凯文您好');
    // 页面上不能有在线表单
    await expect(page.locator('main form')).toHaveCount(0);
    const types = await page.locator('script[type="application/ld+json"]').evaluateAll((ss) =>
      ss.flatMap((s) => { const j = JSON.parse(s.textContent ?? '{}'); return (j['@graph'] ?? [j]).map((n: { '@type': string }) => n['@type']); }));
    expect(types).toEqual(expect.arrayContaining(['ContactPage', 'Person', 'BreadcrumbList']));
    expect(errors).toEqual([]);
  });
});

test.describe('评分模拟实验室', () => {
  test('默认条件（托管网络）85 分；再勾选 Tor 扣 30 分；取消全部数据源后不显示数值', async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto('/ip-purity/simulator/');
    const sim = page.locator('[data-simulator]').first();
    const result = sim.locator('[data-result]');
    await expect(result).toContainText('85 分');
    await sim.locator('input[name="tor"]').check();
    await expect(result).toContainText('55 分');
    for (const n of ['src-abuseipdb', 'src-privacy', 'src-torList', 'src-networkType', 'src-dnsbl']) {
      await sim.locator(`input[name="${n}"]`).uncheck();
    }
    await expect(result).toContainText('数据不足');
    // 表单提交不应导致页面跳转
    await sim.locator('form').evaluate((f: HTMLFormElement) => f.requestSubmit());
    await expect(page).toHaveURL(/\/ip-purity\/simulator\/$/);
    expect(errors).toEqual([]);
  });
});

test.describe('API', () => {
  test('lookup 拒绝 GET、缺少授权、私有地址与跨域请求', async ({ request }) => {
    expect((await request.get('/api/ip/lookup')).status()).toBe(405);
    expect((await request.post('/api/ip/lookup', { data: { ip: '1.1.1.1' } })).status()).toBe(400);
    expect((await request.post('/api/ip/lookup', { data: { ip: '192.168.1.1', consent: true } })).status()).toBe(422);
    expect((await request.post('/api/ip/lookup', { data: { ip: 'not-an-ip', consent: true } })).status()).toBe(422);
    const cross = await request.post('/api/ip/lookup', { data: { ip: '1.1.1.1', consent: true }, headers: { Origin: 'https://evil.example' } });
    expect(cross.status()).toBe(403);
  });

  test('API 响应不可缓存且不被索引', async ({ request }) => {
    const r = await request.get('/api/ip/current');
    expect(r.status()).toBe(200);
    expect(r.headers()['cache-control']).toContain('no-store');
    expect(r.headers()['x-robots-tag']).toContain('noindex');
  });

  test('DNS 检测在未配置时如实返回 not_configured', async ({ request }) => {
    expect((await request.get('/api/network/dns')).status()).toBe(405);
    const r = await request.post('/api/network/dns', { data: { token: 'abcdefghijklmnop1234' } });
    const j = await r.json();
    expect(JSON.stringify(j)).toContain('not_configured');
  });
});

test.describe('SEO 文件', () => {
  test('robots.txt 与 sitemap.xml', async ({ request }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap: https://jichangip.blog/sitemap.xml');
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).toContain('<loc>https://jichangip.blog/</loc>');
    expect(sitemap).not.toContain('/api/');
  });
});
