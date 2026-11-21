import { expect, test } from '@playwright/test';

test('3D 场景加载 + 数据面板 + 一键演示', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/?autows=1');

  /* 场景启动：FPS 有读数即说明主循环在跑 */
  await expect.poll(async () => page.locator('#fps').innerText(), { timeout: 60000 })
    .not.toBe('-- FPS');

  await expect(page.locator('#scene')).toBeVisible();
  await expect(page.locator('#iotRoot')).toBeVisible();
  await expect(page.locator('.iot-status')).toContainText('接收');

  /* 数据面板新增 TCP 与数据源模式 */
  await expect(page.locator('.iot-row', { hasText: 'TCP 地址' })).toBeVisible();
  await expect(page.locator('.mode-seg button', { hasText: '实时' })).toBeVisible();

  /* 一键演示 */
  await page.locator('#topDemo').click();
  await expect(page.locator('.demo-overlay')).toBeVisible();
  await expect(page.locator('.demo-caption')).toContainText('入口');

  /* Esc 退出 */
  await page.keyboard.press('Escape');
  await expect(page.locator('.demo-overlay')).toBeHidden();

  expect(pageErrors).toEqual([]);
});
