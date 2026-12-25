import { expect, test } from '@playwright/test';
import { stepper } from './helpers.ts';

test('the talk timer counts 120 seconds, shakes for the last ten, and starts again with a tap', async ({ page }) => {
  await page.clock.install();
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const timer = page.locator('[data-timer]');
  const title = page.getByRole('main').getByRole('heading', { level: 1 });
  await expect(page.getByRole('group', { name: '切换到谁的手机' })).toBeVisible();
  await expect(timer).toHaveCount(0);
  // The talk has no countdown of its own, so nothing ends it here.
  for (let i = 0; i < 80 && !(await title.filter({ hasText: '白天发言' }).count()); i++) {
    await step();
    // Only by day.
    if (await page.locator('header').getByText(/^第 \d+ 夜$/).count()) await expect(timer).toHaveCount(0);
  }
  await expect(timer).toHaveAccessibleName('发言计时，点一下开始 120 秒');
  await page.clock.runFor(5_000);
  await expect(timer).toHaveText('120');
  const more = page.getByRole('button', { name: '发言加 30 秒' });
  await expect(more).toHaveCount(0);

  await timer.click();
  await page.clock.runFor(30_000);
  await expect(timer).toHaveAttribute('data-timer', 'running');
  expect(Number(await timer.textContent())).toBeLessThanOrEqual(90);
  // The next player talks.
  await timer.click();
  await expect(timer).toHaveText(/^1(20|1\d)$/);
  await page.clock.runFor(112_000);
  await expect(timer).toHaveAttribute('data-timer', 'ringing');
  await expect(timer).toHaveCSS('animation-name', 'alarm-ring');
  // The sheriff may talk longer.
  await more.click();
  await expect(timer).toHaveAttribute('data-timer', 'running');
  await expect(timer).toHaveText(/^3\d$/);
  await page.clock.runFor(42_000);
  await expect(timer).toHaveText('0');
  await expect(timer).toHaveCSS('animation-name', 'none');
  await timer.click();
  await expect(timer).toHaveText(/^1(20|1\d)$/);
});

test('a player ends their own last words, which have no countdown on the phones or the big screen', async ({ page }) => {
  // Plays through a night, and the pause before daybreak takes ten seconds by itself.
  test.setTimeout(60_000);
  const go = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: '开大屏' }).click();
  const screen = await popup;
  await page.getByRole('button', { name: '开始游戏' }).click();
  await page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button', { name: /狼人/ }).first().click();
  const signup = page.getByRole('heading', { name: /竞选警长/ });
  for (let i = 0; i < 40 && !(await signup.isVisible()); i++) await go();
  await page.getByRole('button', { name: '技能' }).click();
  await page.getByRole('button', { name: '自爆' }).click();
  await expect(page.getByRole('heading', { name: '法官公布' })).toBeVisible();
  const words = page.getByRole('heading', { name: /发表遗言$/ });
  for (let i = 0; i < 5 && !(await words.isVisible()); i++) await go();
  await expect(screen.getByRole('heading', { name: /发表遗言$/ })).toBeVisible();
  await expect(screen.locator('strong.h-44')).toHaveCount(0);
  if (process.env.SHOTS) for (const [name, p] of Object.entries({ phone: page, screen })) await p.screenshot({ path: `${process.env.SHOTS}/words-${name}.png` });
  await expect(page.getByRole('button', { name: '下一阶段' })).toBeVisible();
  await page.getByRole('button', { name: '结束遗言' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '结束遗言' }).click();
  await expect(words).toBeHidden();
  await expect(screen.getByRole('heading', { name: /发表遗言$/ })).toBeHidden();
});
