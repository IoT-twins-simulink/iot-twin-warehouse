import { expect, test } from '@playwright/test';

test('V6.0 3D 场景加载 + 光影切换 + 联动规则 + 设备布置/撤销 + 大屏 + 演示', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto('/?quality=eco');

  /* 等待 3D 场景几何构筑完成，loading 遮罩退出 */
  await expect(page.locator('#loading')).toHaveClass(/done/, { timeout: 60000 });

  /* 场景渲染循环运行：FPS 产生有效读数 */
  await expect.poll(async () => page.locator('#fps').innerText(), { timeout: 45000 })
    .not.toBe('-- FPS');

  /* 九大传送点全部渲染 */
  await expect(page.locator('#viewlist .view-btn')).toHaveCount(9);

  /* 光影预设切换（昼 / 昏 / 夜 / 昼） */
  await page.locator('.light-seg button', { hasText: '昏' }).click();
  await expect(page.locator('.light-seg button', { hasText: '昏' })).toHaveClass(/active/);
  await page.locator('.light-seg button', { hasText: '夜' }).click();
  await expect(page.locator('.light-seg button', { hasText: '夜' })).toHaveClass(/active/);
  await page.locator('.light-seg button', { hasText: '昼' }).click();

  /* 数据控制台：注入示例 + 告警测试 */
  await expect(page.locator('#iotRoot')).not.toHaveClass(/hidden/);
  await page.locator('.iot-foot button', { hasText: '注入示例' }).click();
  await expect(page.locator('#envA')).not.toHaveText('--');
  await page.locator('.iot-foot button', { hasText: '告警测试' }).click();
  await expect(page.locator('#topRules .top-badge')).toBeVisible();

  /* 12 条联动规则抽屉与演练 */
  await page.locator('#topRules').click();
  await expect(page.locator('.rules-drawer')).toBeVisible();
  await expect(page.locator('.rd-rule')).toHaveCount(12);
  await page.locator('.rd-drill-btn', { hasText: '冷链超温 R02' }).click();
  await page.locator('.rd-drill-reset').click();
  await page.locator('.rd-close').click();
  await expect(page.locator('.rules-drawer')).toBeHidden();

  /* 设备库示例一键布置 8 台 + 撤销 1 步 */
  await page.locator('#libSeed').click();
  await expect(page.locator('#libTotal')).toHaveText('8 台');
  await page.locator('#libUndo').click();
  await expect(page.locator('#libTotal')).toHaveText('7 台');

  /* 全流程检测大屏（O）打开、验证 9 大分区并关闭 */
  await page.locator('#topInspect').click();
  await expect(page.locator('.inspect-screen')).toBeVisible();
  await expect(page.locator('.zone-cell')).toHaveCount(9);
  await page.locator('.is-close').click();
  await expect(page.locator('.inspect-screen')).toBeHidden();

  /* 一键演示与 Esc 退出 */
  await page.locator('#topDemo').click();
  await expect(page.locator('.demo-overlay')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.demo-overlay')).toBeHidden();

  expect(pageErrors).toEqual([]);
});
