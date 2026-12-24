import { expect, test } from '@playwright/test';

/** The real server needs a database and a mail service, so this answers in its place. */
test('signs up with an email code, through a reload, and picks a name', async ({ page }) => {
  const sent: Record<string, unknown> = {};
  let verified = false;
  await page.route('**/api/me', (r) => {
    if (r.request().method() === 'PUT') {
      sent.name = r.request().postDataJSON().name;
      return r.fulfill({ status: 204 });
    }
    return r.fulfill({ json: { signIn: true, google: true, email: true, account: verified ? { name: sent.name ?? '玩家1234', avatar: 'b', named: !!sent.name, admin: false } : null } });
  });
  await page.route('**/api/auth/email', (r) => {
    sent.email = r.request().postDataJSON().email;
    return r.fulfill({ status: 204 });
  });
  await page.route('**/api/auth/email/verify', (r) => {
    const { code, to } = r.request().postDataJSON();
    verified = code === '123456';
    return verified ? r.fulfill({ json: { to, named: false } }) : r.fulfill({ status: 400, json: { error: 'wrongCode' } });
  });

  await page.goto('/welcome');
  await page.getByRole('link', { name: '登录', exact: true }).click();
  await expect(page.getByRole('link', { name: '用 Google 登录' })).toHaveAttribute('href', /^\/api\/auth\/google\?to=.*%2Fwelcome$/);
  await page.getByLabel('邮箱').fill('ming@example.com');
  await page.getByRole('button', { name: '发登录码' }).click();
  await expect(page.getByText('登录码发到了 ming@example.com')).toBeVisible();
  await expect(page.getByRole('button', { name: /秒后可重发/ })).toBeDisabled();
  expect(sent.email).toBe('ming@example.com');

  // Reading the email in another app can make the phone reload the page.
  await page.reload();
  await expect(page.getByRole('button', { name: /^(5\d|60) 秒后可重发$/ })).toBeDisabled();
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

test('a code can be sent again after a minute, and going back does not get past that', async ({ page }) => {
  await page.clock.install();
  let asked = 0;
  let wait = 0;
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: false, email: true, account: null } }));
  await page.route('**/api/auth/email', (r) => {
    asked += 1;
    return wait ? r.fulfill({ status: 429, json: { error: 'tooManyCodes', wait } }) : r.fulfill({ status: 204 });
  });
  await page.goto('/sign-in');
  const send = page.getByRole('button', { name: '发登录码' });
  const held = page.getByRole('button', { name: /秒后可重发$/ });
  await page.getByLabel('邮箱').fill('ming@example.com');
  await send.click();
  await expect(held).toBeDisabled();
  await page.getByRole('button', { name: '换一个邮箱' }).click();
  await expect(held).toBeDisabled();
  await page.reload();
  await page.getByLabel('邮箱').fill('Ming@example.com');
  await expect(held).toBeDisabled();
  // Another address does not have to wait.
  await page.getByLabel('邮箱').fill('hong@example.com');
  await expect(send).toBeEnabled();
  await page.getByLabel('邮箱').fill('ming@example.com');
  await page.clock.runFor(61_000);
  expect(asked).toBe(1);
  // Sent from another phone just now: the server says how long is left.
  wait = 12;
  await send.click();
  await expect(page.getByRole('alert')).toContainText('发得太频繁了');
  await expect(page.getByRole('button', { name: /^1[12] 秒后可重发$/ })).toBeDisabled();
  wait = 0;
  await page.clock.runFor(13_000);
  await send.click();
  await expect(page.getByText('登录码发到了 ming@example.com')).toBeVisible();
  await page.clock.runFor(61_000);
  await page.getByRole('button', { name: '重新发送' }).click();
  await expect(held).toBeDisabled();
  expect(asked).toBe(4);
});

test('asks Turnstile for a new pass for each code', async ({ page }) => {
  await page.clock.install();
  const passes: unknown[] = [];
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: true, captcha: 'site-key', account: null } }));
  await page.route('**/api/auth/email', (r) => {
    passes.push(r.request().postDataJSON().captcha);
    return passes.length === 1 ? r.fulfill({ status: 403, json: { error: 'notHuman' } }) : r.fulfill({ status: 204 });
  });
  await page.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({
    contentType: 'text/javascript',
    body: "let n = 0; window.turnstile = { render: (at, o) => { setTimeout(() => o.callback(o.sitekey + ++n), 500); return 'w' + n; }, remove() {} };",
  }));
  await page.goto('/sign-in');
  await page.getByLabel('邮箱').fill('ming@example.com');
  await expect(page.getByRole('button', { name: '正在确认你不是机器人…' })).toBeDisabled();
  await page.clock.runFor(600);
  await page.getByRole('button', { name: '发登录码' }).click();
  await expect(page.getByRole('alert')).toContainText('没能确认你不是机器人');
  await page.clock.runFor(600);
  await page.getByRole('button', { name: '发登录码' }).click();
  await expect(page.getByText('登录码发到了 ming@example.com')).toBeVisible();
  await page.clock.runFor(62_000);
  await page.clock.runFor(600);
  await page.getByRole('button', { name: '重新发送' }).click();
  await expect.poll(() => passes).toEqual(['site-key1', 'site-key2', 'site-key3']);
});

test('says so when Turnstile cannot load, and Google still works', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: true, captcha: 'site-key', account: null } }));
  await page.route('https://challenges.cloudflare.com/**', (r) => r.abort());
  await page.goto('/sign-in');
  await expect(page.getByRole('alert')).toContainText('或者用 Google 登录');
  await expect(page.getByRole('link', { name: '用 Google 登录' })).toBeVisible();
  await expect(page.getByRole('button', { name: '发登录码' })).toBeDisabled();
});

test('says when Google sign-in failed, and shows only what is open', async ({ page }) => {
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: false, account: null } }));
  await page.goto('/sign-in?failed=1');
  await expect(page.getByRole('alert')).toContainText('登录没有成功');
  await expect(page.getByRole('link', { name: '用 Google 登录' })).toBeVisible();
  await expect(page.getByLabel('邮箱')).toHaveCount(0);
});

test('a new Google account picks a name before going on, and only within this site', async ({ page }) => {
  let account = { name: 'Real Name', avatar: 'b', google: true, googleAvatar: null, named: false, admin: false };
  await page.route('**/api/me', (r) => {
    if (r.request().method() === 'PUT') {
      account = { ...account, ...r.request().postDataJSON(), named: true };
      return r.fulfill({ status: 204 });
    }
    return r.fulfill({ json: { signIn: true, google: true, email: true, account } });
  });
  await page.goto('/sign-in?name=1&to=https%3A%2F%2Fevil.example%2F');
  await expect(page.getByText('名字定了就不能自己改')).toBeVisible();
  await expect(page.getByLabel('你的名字')).toHaveValue('Real Name');
  await page.getByLabel('你的名字').fill('小满');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page).toHaveURL('http://localhost:5174/');

  // From now on the name is only shown, and signing out is one tap away.
  let out = false;
  await page.route('**/api/auth/logout', (r) => { out = true; return r.fulfill({ status: 204 }); });
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: true, account: out ? null : account } }));
  await page.goto('/new');
  await expect(page.locator('form').getByText('小满', { exact: true })).toBeVisible();
  await expect(page.getByLabel('你的名字')).toHaveCount(0);
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: '小满' }).click();
  await expect(page.getByRole('link', { name: '管理玩家' })).toHaveCount(0);
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('banner').getByRole('button', { name: '小满' })).toHaveCount(0);
});

test('an admin finds a player and changes the name', async ({ page }) => {
  const players = [{ id: 2, name: '阿坤', avatar: 'a', admin: false, at: 0 }, { id: 1, name: '小满', avatar: 'b', admin: true, at: 0 }];
  await page.route('**/api/me', (r) => r.fulfill({ json: { signIn: true, google: true, email: true, account: { name: '小满', avatar: 'b', google: false, googleAvatar: null, named: true, admin: true } } }));
  await page.route(/\/api\/players/, (r) => {
    const url = new URL(r.request().url());
    if (r.request().method() === 'PUT') return r.fulfill({ json: { name: r.request().postDataJSON().name.trim() } });
    return r.fulfill({ json: { players: players.filter((p) => p.name.includes(url.searchParams.get('search')!)), more: false } });
  });
  await page.goto('/');
  await page.getByRole('banner').getByRole('button', { name: '小满' }).click();
  await expect(page.getByLabel('你的名字')).toHaveValue('小满');
  await page.getByRole('link', { name: '管理玩家' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await page.getByLabel('找名字').fill('阿');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: '改名字' }).click();
  await page.getByLabel('你的名字').fill('坤哥 ');
  await page.getByRole('button', { name: '保存' }).click();
  await expect(page.getByRole('listitem')).toContainText('坤哥');
});
