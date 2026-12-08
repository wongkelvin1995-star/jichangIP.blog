// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://jichangip.blog',
  trailingSlash: 'always',
  build: {
    format: 'directory',
    inlineStylesheets: 'auto',
  },
  compressHTML: true,
  prefetch: false,
  // 不内联脚本，配合 _headers 中的 CSP（script-src 'self'）
  vite: { build: { assetsInlineLimit: 0 } },
  markdown: {
    shikiConfig: { theme: 'github-light' },
  },
});
