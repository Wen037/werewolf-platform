import { expect, test } from '@playwright/test';
import { stepper } from './helpers.ts';

test('the Half-Blood who did not choose reads at dawn whom chance picked, only while holding for the role', async ({ page }) => {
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
  for (let i = 0; i < 40 && !(await title.filter({ hasText: /^天亮了，竞选警长$/ }).count()); i++) await step();
  const peek = page.getByRole('button', { name: '按住看身份' });
  const picked = page.getByText(/^你没有选，随机选 \d+ 号做榜样$/);
  await expect(main.getByRole('button', { name: '上警', exact: true })).toBeVisible();
  await expect(page.getByText(/随机/)).toHaveCount(0);
  await peek.dispatchEvent('pointerdown', { pointerId: 1 });
  await expect(picked).toBeVisible();
  await peek.dispatchEvent('pointerup', { pointerId: 1 });
  await expect(picked).toHaveCount(0);
  await seats.getByRole('button', { name: /预言家/ }).click();
  await expect(seats.getByRole('button', { name: /预言家/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(main.getByRole('button', { name: '上警', exact: true })).toBeVisible();
  await peek.dispatchEvent('pointerdown', { pointerId: 1 });
  await expect(page.getByText(/以前几夜|预言家/).first()).toBeVisible();
  await expect(page.getByText(/随机/)).toHaveCount(0);
});

test('every phone asks to hold for the role after a night in which someone may have been turned, and only then tells who was', async ({ page }) => {
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /觉醒石像鬼/ }).first().check();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const main = page.getByRole('main');
  const title = main.getByRole('heading', { level: 1 });
  for (let i = 0; i < 40 && !(await title.filter({ hasText: /^天亮了，竞选警长$/ }).count()); i++) await step();
  const peek = page.getByRole('button', { name: '按住看身份' });
  const seats = page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button');
  const answer = page.getByText(/^(你是转化者，已加入狼人阵营|你没有被转化)$/);
  await expect(main.getByText('按住看身份，看自己有没有被转化')).toBeVisible();
  await expect(answer).toHaveCount(0);
  // The sign-up is short, so the twelve phones are read with as little waiting as possible.
  const told: string[] = [];
  for (let i = 0; i < 12; i++) {
    await seats.nth(i).click();
    await expect(main.getByText('按住看身份，看自己有没有被转化')).toBeVisible();
    await expect(page.getByText(`${i + 1} 号 ${i ? `Bot ${i + 1}` : '房主'}`)).toBeVisible();
    await peek.dispatchEvent('pointerdown', { pointerId: 1 });
    told.push(await answer.innerText({ timeout: 2_000 }));
    await peek.dispatchEvent('pointerup', { pointerId: 1 });
    await expect(answer).toHaveCount(0);
  }
  expect(told.filter((x) => x.startsWith('你是'))).toHaveLength(1);
});
