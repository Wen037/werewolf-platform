import { expect, test, type Page } from '@playwright/test';
import { stepper } from './helpers.ts';
import { rawTable, takeOver } from './raw.ts';

/** Names of the animations that keep moving. */
const moving = (page: Page) => page.evaluate(() => [...new Set(document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).map((a) => (a as CSSAnimation).animationName))]);

test('a phone nobody touches goes dark during a talk, and a tap only lights it up', async ({ page }) => {
  await page.clock.install();
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const title = page.getByRole('main').getByRole('heading', { level: 1 });
  await expect(page.getByRole('group', { name: '切换到谁的手机' })).toBeVisible();
  const dark = page.getByRole('button', { name: /省电中/ });
  for (let i = 0; i < 80 && !(await title.filter({ hasText: '白天发言' }).count()); i++) await step();

  await expect.poll(() => moving(page)).toContain('firefly');
  await page.clock.runFor(11_000);
  // The page draws the change a moment after its clock has moved.
  await expect.poll(() => moving(page)).toEqual([]);
  await expect(dark).toHaveCount(0);
  // The public record scrolls by itself when something is added, and that is not a touch.
  await page.getByRole('log', { name: '公共记录' }).dispatchEvent('scroll');
  await page.clock.runFor(20_000);
  await expect(dark).toBeVisible();
  await expect(dark).toContainText('白天发言');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/dark.png` });

  // The button to go on lies under this tap, and must not feel it.
  const next = (await page.getByRole('button', { name: '下一阶段', exact: true }).boundingBox())!;
  await page.touchscreen.tap(next.x + next.width / 2, next.y + next.height / 2);
  await expect(dark).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => moving(page)).toContain('firefly');

  // Not while this phone times the talk.
  await page.locator('[data-timer]').click();
  await page.clock.runFor(45_000);
  await expect(dark).toHaveCount(0);

  // Once the timer is over it may go dark again, and the next stage lights the page by itself.
  await page.clock.runFor(150_000);
  await expect(dark).toBeVisible();
  await page.getByRole('button', { name: '下一阶段', exact: true }).dispatchEvent('click');
  const sure = page.getByRole('dialog').getByRole('button').last();
  if (await sure.count()) await sure.dispatchEvent('click');
  await expect(title.filter({ hasText: '白天发言' })).toHaveCount(0);
  await expect(dark).toHaveCount(0);
});

test('at night nothing moves on any phone, touched or not', async ({ browser, request }) => {
  const table = await rawTable(request);
  const page = await takeOver(browser, table.phones[4]!);
  await page.goto(`/r/${table.code}`);
  await expect(page.getByRole('button', { name: '准备' })).toBeEnabled();
  table.nightfall();
  await expect(page.getByRole('main').getByText('天黑请闭眼').first()).toBeVisible();
  expect(await moving(page)).not.toContain('firefly');
  await page.mouse.click(200, 300);
  expect(await moving(page)).not.toContain('firefly');
});
