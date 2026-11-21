import { defineConfig } from '@playwright/test';

/* 本机已装 Edge，直接复用 channel: 'msedge'，无需下载浏览器内核 */
export default defineConfig({
  testDir: './e2e',
  timeout: 90000,
  expect: { timeout: 30000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:1420',
    channel: 'msedge',
    headless: true,
    viewport: { width: 1600, height: 960 }
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:1420',
    reuseExistingServer: true,
    timeout: 90000
  }
});
