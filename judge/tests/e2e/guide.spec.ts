import { expect, test } from '@playwright/test';
import { device, openRoom, scan } from './helpers.ts';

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
