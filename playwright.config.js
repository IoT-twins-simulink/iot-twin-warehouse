import fs from 'node:fs';
import process from 'node:process';
import { defineConfig } from '@playwright/test';

const isCI = !!process.env.CI;
const isWin = process.platform === 'win32';
const hasLocalChrome = !isWin && fs.existsSync('/usr/bin/google-chrome');

const launchOptions = {
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--no-sandbox'
  ]
};

const use = {
  baseURL: 'http://127.0.0.1:1420',
  headless: true,
  viewport: { width: 1600, height: 960 },
  launchOptions
};

if (!isCI && isWin) {
  use.channel = 'msedge';
} else if (!isCI && hasLocalChrome) {
  launchOptions.executablePath = '/usr/bin/google-chrome';
}

export default defineConfig({
  testDir: './e2e',
  timeout: 150000,
  expect: { timeout: 45000 },
  reporter: [['list']],
  use,
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:1420',
    reuseExistingServer: !isCI,
    timeout: 120000
  }
});
