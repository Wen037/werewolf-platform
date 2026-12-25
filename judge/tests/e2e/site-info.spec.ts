import { expect, test } from '@playwright/test';
import { openRoom } from './helpers.ts';

test('both home pages say that this is a beta, with a guide and the updates', async ({ page }) => {
  for (const path of ['/', '/welcome']) {
    await page.goto(path);
    await expect(page.getByText('Beta', { exact: true })).toBeVisible();
    for (const [button, title, text] of [['怎么玩', '怎么玩', '开局前'], [/^Beta .*更新记录$/, '更新记录', 'Beta 0.1']] as const) {
      await page.getByRole('button', { name: button, exact: true }).click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByRole('heading', { name: title, level: 2 })).toBeVisible();
      await expect(sheet.getByRole('heading', { name: text })).toBeAttached();
      await sheet.getByRole('button', { name: '关闭' }).click();
      await expect(sheet).toHaveCount(0);
    }
    await expect(page.getByRole('link', { name: '报告问题' })).toHaveAttribute('href', '/board?in=bug');
  }
});

test('the guide also opens while waiting for players, where no Beta tag takes up room', async ({ page }) => {
  await openRoom(page);
  await expect(page.getByText('Beta', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '怎么玩' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: '怎么玩' })).toBeVisible();
});
