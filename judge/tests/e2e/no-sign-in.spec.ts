import { expect, test } from '@playwright/test';
import { device, openRoom } from './helpers.ts';

/** Signing in is only for the message board. */
for (const [path, button] of [['/new', '开房'], ['/test', '开测试房间']] as const) {
  test(`${path} opens a room without signing in or a name`, async ({ page }) => {
    await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, account: null } }));
    await page.goto(path);
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page).toHaveURL(/\/r\/\d{4}/);
  });
}

test('a guest joins with one tap and is named after the seat', async ({ page, browser }) => {
  const room = await openRoom(page);
  const guest = await device(browser);
  await guest.goto(`/r/${room.code}#${room.password}`);
  await guest.getByRole('button', { name: '加入房间' }).click();
  await guest.getByRole('button', { name: '3 号，空位', exact: true }).click();
  await expect(page.getByRole('button', { name: /3 号，玩家3/ })).toBeVisible();
  // A name that was made up is not kept for the next room.
  await guest.goto('/new');
  await expect(guest.getByLabel('你的名字')).toHaveValue('');
});
