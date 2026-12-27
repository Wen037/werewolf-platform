import { expect, test } from '@playwright/test';

const id = (n: number) => `${n}1111111-1111-4111-8111-111111111111`;
const account = { name: '小满', avatar: 'b', google: false, googleAvatar: null, named: true, admin: false };

test('a signed-in player opens a past game from their picture', async ({ page }) => {
  const now = Date.now();
  const games = [
    { id: id(1), board: 'classic', winner: 'good', endedAt: now - 2 * 3_600_000, mine: { seat: 3, roles: ['seer'], won: true } },
    { id: id(2), board: 'dualIdentity', winner: 'good', endedAt: now - 3 * 86_400_000, mine: { seat: 11, roles: ['wolf', 'villager'], won: false } },
    { id: id(3), board: 'custom:wolf3-seer1-villager4', winner: 'wolf', endedAt: now - 20 * 86_400_000, mine: null },
  ];
  let online = false;
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: true, account } }));
  await page.route('**/api/history', (r) => (online ? r.fulfill({ json: games }) : r.abort()));
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: '小满' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('heading', { name: '最近 30 天的对局' })).toBeVisible();
  online = true;
  await sheet.getByRole('button', { name: '再试一次' }).click();
  await expect(sheet.getByRole('listitem')).toHaveCount(3);
  await expect(sheet.getByRole('listitem').nth(0)).toContainText('3 号 · 预言家');
  await expect(sheet.getByRole('listitem').nth(0)).toContainText('胜');
  await expect(sheet.getByRole('listitem').nth(1)).toContainText('狼人 + 平民');
  await expect(sheet.getByRole('listitem').nth(1)).toContainText('负');
  await expect(sheet.getByRole('listitem').nth(2)).toContainText('观战主持');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/past-games.png` });
  await sheet.getByRole('link').first().click();
  await expect(page).toHaveURL(`/g/${id(1)}`);
});

test('says so when there are no games yet', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: true, account } }));
  await page.route('**/api/history', (r) => r.fulfill({ json: [] }));
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: '小满' }).click();
  await expect(page.getByRole('dialog')).toContainText('还没有。登录后打完的局会出现在这里。');
});
