import { expect, test } from '@playwright/test';
import { openRoom, tapNext } from './helpers.ts';

test('a newcomer sees what to tap next, and can turn that off', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '天黑，请闭眼。' })).toBeVisible();
  await expect(page.getByRole('link', { name: '创建房间' })).toHaveAttribute('data-hint');
  await openRoom(page);
  await expect(page.getByText('点闪光的空位坐下')).toBeVisible();
  await expect(page.locator('main [data-open]')).toHaveCount(12);
  await page.getByRole('button', { name: '3 号，空位', exact: true }).click();
  await expect(page.getByRole('button', { name: '打开声音' })).toHaveAttribute('data-hint');
  await expect(page.locator('main [data-open]')).toHaveCount(0);

  const glow = () => page.getByRole('button', { name: '打开声音' }).evaluate((el) => getComputedStyle(el, '::before').animationName);
  expect(await glow()).toBe('hint');
  await page.getByRole('button', { name: '新手引导：开' }).click();
  expect(await glow()).toBe('none');
  await page.reload();
  await expect(page.getByRole('button', { name: '新手引导：关' })).toBeVisible();
});

test('the host goes back a step by day, and the record says so', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.getByText('手指按住卡片看身份')).toBeVisible();
  const title = page.getByRole('heading', { level: 1 });
  const next = page.getByRole('button', { name: '下一步', exact: true });
  await expect(async () => {
    if (await next.isEnabled()) await tapNext(page, { timeout: 1000 });
    await expect(title).toHaveText('放逐投票', { timeout: 300 });
  }).toPass({ timeout: 90_000, intervals: [50] });
  await page.getByRole('button', { name: '退回上一步' }).click();
  const ask = page.getByRole('dialog');
  await expect(ask.getByRole('heading')).toHaveText('退回到「白天发言」？');
  await ask.getByRole('button', { name: '退回上一步' }).click();
  await expect(ask).toHaveCount(0);
  await expect(page.getByRole('log').getByText('房主退回到「白天发言」，从这里重新来。')).toBeVisible();
  await expect(page.getByRole('button', { name: '下一阶段' })).toHaveAttribute('data-hint');
});
