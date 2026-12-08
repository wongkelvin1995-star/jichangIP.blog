import { defineConfig } from '@playwright/test';

/**
 * 端到端测试：对构建产物 + Pages Functions（wrangler pages dev）运行。
 * 先 npm run build，再 npm run test:e2e。
 * 默认使用本机已安装的 Microsoft Edge（channel: 'msedge'），无需下载浏览器；
 * 可用 PW_CHANNEL=chrome 或 PW_CHANNEL= （空，使用 Playwright 自带 Chromium）覆盖。
 */
const channel = process.env.PW_CHANNEL ?? 'msedge';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:8788',
    ...(channel ? { channel } : {}),
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
  },
  webServer: {
    command: 'npx wrangler pages dev dist --port 8788',
    url: 'http://localhost:8788/',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
