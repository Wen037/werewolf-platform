import { expect, test } from '@playwright/test';

/** Signing in is only for the message board. */
for (const [path, button] of [['/new', '开房'], ['/test', '开测试房间']] as const) {
  test(`${path} opens a room without signing in`, async ({ page }) => {
    await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, account: null } }));
    await page.goto(path);
    await page.getByLabel('你的名字').fill('小满');
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page).toHaveURL(/\/r\/\d{4}/);
  });
}
