import { expect, test } from '@playwright/test';
import { stepper } from './helpers.ts';

test('the Half-Blood who did not choose reads at dawn whom chance picked, and nobody else does', async ({ page }) => {
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /混/ }).first().check();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await seats.getByRole('button', { name: /混血儿/ }).click();
  const main = page.getByRole('main');
  const title = main.getByRole('heading', { level: 1 });
  for (let i = 0; i < 40 && !(await title.filter({ hasText: /^天亮了$/ }).count()); i++) await step();
  await expect(main.getByText(/^你没有选，随机选 \d+ 号做榜样$/)).toBeVisible();
  await seats.getByRole('button', { name: /预言家/ }).click();
  await expect(main.getByText('请等待')).toBeVisible();
  await expect(main.getByText(/随机/)).toHaveCount(0);
  await step();
  await expect(title).toHaveText('竞选警长');
});
