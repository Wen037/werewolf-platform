import { expect, test } from '@playwright/test';
import { device, openRoom, scan, stepper } from './helpers.ts';

test('read about any board before choosing it', async ({ page }) => {
  await page.goto('/new');
  await page.getByRole('button', { name: '狼王魔术师：板子说明' }).click();
  const guide = page.getByRole('dialog');
  await expect(guide.getByRole('heading', { name: '狼王魔术师' })).toBeVisible();
  await expect(guide.getByRole('heading', { name: '魔术师', exact: true })).toBeVisible();
  await expect(guide.getByRole('heading', { name: '守卫' })).toHaveCount(0);
  await guide.getByRole('button', { name: '关闭' }).click();
  await expect(guide).toHaveCount(0);
  // Reading does not choose.
  await expect(page.getByRole('radio', { name: /狼王魔术师/ })).not.toBeChecked();
});

test('everyone can read about the board while waiting, and closing it keeps the board list open', async ({ page, browser }) => {
  const room = await openRoom(page);
  const player = await device(browser);
  await scan(player, room, '小明');
  await player.getByRole('button', { name: '预女猎白：板子说明' }).click();
  await expect(player.getByRole('dialog').getByRole('heading', { name: '白痴' })).toBeVisible();
  await player.getByRole('dialog').getByRole('button', { name: '关闭' }).click();

  await page.getByRole('button', { name: '换板子' }).click();
  await page.getByRole('button', { name: '狼美人骑士：板子说明' }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: '关闭' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.getByRole('radio', { name: /狼美人骑士/ }).check();
  await page.getByRole('button', { name: '换成这副' }).click();

  // The guide follows the board.
  await player.getByRole('button', { name: '狼美人骑士：板子说明' }).click();
  await expect(player.getByRole('dialog').getByRole('heading', { name: '狼美人', exact: true })).toBeVisible();
});

test('any player can read about the board during a game, but not at night', async ({ page }) => {
  test.setTimeout(60_000);
  const next = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /狼美人骑士/ }).check();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const link = page.getByRole('button', { name: '狼美人骑士：板子说明' });
  const read = async () => {
    await link.click();
    const guide = page.getByRole('dialog');
    await expect(guide.getByRole('heading', { name: '狼美人', exact: true })).toBeVisible();
    await guide.getByRole('button', { name: '关闭' }).click();
    await expect(guide).toHaveCount(0);
  };
  const second = page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button', { name: /^2 / });
  await second.click();
  // Another player's phone starts fresh, which would close a guide opened before the server has switched.
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  await read();
  await next();
  await expect(page.getByText('第 1 夜')).toBeVisible();
  await expect(link).toHaveCount(0);
  const title = page.getByRole('main').locator('..').locator('header');
  while (!/第 \d+ 天/.test((await title.textContent())!)) await next();
  await read();
});

test('share what a board is about, and read it without a room', async ({ page, context, browser }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // As in WeChat: no share menu, so it copies.
  await page.addInitScript(() => { delete (Navigator.prototype as Partial<Navigator>).share; });
  await page.goto('/new');
  await page.getByRole('button', { name: '狼王魔术师：板子说明' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '分享板子介绍' }).click();
  await expect(page.getByText('链接已复制，去微信粘贴')).toBeInViewport();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('狼王魔术师');
  expect(copied).toContain('狼人×3');

  const friend = await device(browser);
  await friend.goto(copied.split('\n').at(-1)!);
  await expect(friend.getByRole('heading', { name: '狼王魔术师' })).toBeVisible();
  await expect(friend.getByRole('heading', { name: '魔术师', exact: true })).toBeVisible();
  await expect(friend.getByRole('button', { name: '分享板子介绍' })).toBeVisible();
});

test('the phone\'s own share menu gets the link of a custom board', async ({ page }) => {
  await page.addInitScript(() => {
    Navigator.prototype.share = async (data) => { document.title = data!.url!; };
  });
  await page.goto('/new');
  await page.getByRole('button', { name: /^自定义.*：板子说明/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: '分享板子介绍' }).click();
  await expect(page).toHaveTitle(/\/guide\/custom_[\w-]+$/); // A colon would never load on the live site.
  await page.goto(await page.title());
  await expect(page.getByRole('heading', { name: /^自定义 3 狼/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: '女巫' })).toBeVisible();
});

test('a link to a board that does not exist says so', async ({ page }) => {
  await page.goto('/guide/custom_wolf3-nobody1');
  await expect(page.getByText('找不到这副板子')).toBeVisible();
  await expect(page.getByRole('link', { name: '回主页' })).toBeVisible();
});
