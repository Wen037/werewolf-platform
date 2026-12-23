import { expect, test } from '@playwright/test';

/** The real server needs a database and a mail service, so this answers in its place. */
test('signs up with an email code, through a reload, and picks a name', async ({ page }) => {
  const sent: Record<string, unknown> = {};
  await page.route('**/api/me', (r) => {
    if (r.request().method() === 'PUT') {
      sent.name = r.request().postDataJSON().name;
      return r.fulfill({ status: 204 });
    }
    return r.fulfill({ json: { signIn: true, google: true, email: true, account: sent.name ? { name: sent.name, avatar: 'b' } : null } });
  });
  await page.route('**/api/auth/email', (r) => {
    sent.email = r.request().postDataJSON().email;
    return r.fulfill({ status: 204 });
  });
  await page.route('**/api/auth/email/verify', (r) => {
    const { code, to } = r.request().postDataJSON();
    return code === '123456' ? r.fulfill({ json: { to, isNew: true } }) : r.fulfill({ status: 400, json: { error: 'wrongCode' } });
  });

  await page.goto('/welcome');
  await page.getByRole('link', { name: '登录', exact: true }).click();
  await expect(page.getByRole('link', { name: '用 Google 登录' })).toHaveAttribute('href', /^\/api\/auth\/google\?to=.*%2Fwelcome$/);
  await page.getByLabel('邮箱').fill('ming@example.com');
  await page.getByRole('button', { name: '发登录码' }).click();
  await expect(page.getByText('登录码发到了 ming@example.com')).toBeVisible();
  await expect(page.getByRole('button', { name: /秒后可以重新发送/ })).toBeDisabled();
  expect(sent.email).toBe('ming@example.com');

  // Reading the email in another app can make the phone reload the page.
  await page.reload();
  await page.getByLabel('6 位登录码').fill('000000');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('登录码不对');
  await page.getByLabel('6 位登录码').fill('123456');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.getByLabel('你的名字').fill('小明');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(page.getByRole('banner')).toContainText('小明');
});

test('says when Google sign-in failed, and shows only what is open', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: false, account: null } }));
  await page.goto('/sign-in?failed=1');
  await expect(page.getByRole('alert')).toContainText('登录没有成功');
  await expect(page.getByRole('link', { name: '用 Google 登录' })).toBeVisible();
  await expect(page.getByLabel('邮箱')).toHaveCount(0);
});
