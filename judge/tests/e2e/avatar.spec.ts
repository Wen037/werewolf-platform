import { expect, test } from '@playwright/test';

/** The real server needs a database and Google, so this answers in its place. */
test('changes the picture to a character or an upload', async ({ page }) => {
  const mine = `pic:${'ab'.repeat(16)}`;
  const picture = 'public/avatars/dog.webp';
  let account = { name: '小满', avatar: `pic:${'cd'.repeat(16)}`, google: true, googleAvatar: `pic:${'cd'.repeat(16)}`, named: true, admin: false };
  let uploaded: Buffer | null = null;
  await page.route('**/api/me', (r) => {
    if (r.request().method() !== 'PUT') return r.fulfill({ json: { signIn: true, google: true, email: true, account } });
    account = { ...account, ...r.request().postDataJSON() };
    return r.fulfill({ status: 204 });
  });
  await page.route('**/api/history', (r) => r.fulfill({ json: [] }));
  await page.route('**/api/posts?*', (r) => r.fulfill({ json: { posts: [], more: false } }));
  await page.route('**/api/pictures', (r) => {
    uploaded = r.request().postDataBuffer();
    return r.fulfill({ json: { avatar: mine } });
  });
  await page.route('**/api/pictures/*', (r) => r.fulfill({ path: picture }));

  await page.goto('/board');
  const top = page.getByRole('banner').getByRole('button', { name: '小满' });
  // Nothing to save or cancel until the picture is being changed.
  const save = page.getByRole('button', { name: '保存' });
  await top.click();
  await expect(page.getByRole('button', { name: '退出登录' })).toBeVisible();
  await expect(save).toHaveCount(0);
  await page.getByRole('button', { name: '关闭' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await top.click();
  await page.getByRole('button', { name: '换头像' }).click();
  await page.getByRole('button', { name: '女巫' }).click();
  await page.getByRole('button', { name: '取消' }).click();
  await expect(save).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('img', { name: '你的头像' })).toHaveAttribute('src', `/api/pictures/${'cd'.repeat(16)}`);
  await page.getByRole('button', { name: '换头像' }).click();
  await expect(page.getByRole('button', { name: 'Google 头像' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '女巫' }).click();
  await page.getByRole('button', { name: '保存' }).click();
  await expect(top.locator('img')).toHaveAttribute('src', '/avatars/witch.webp');

  await top.click();
  await page.getByRole('button', { name: '换头像' }).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') });
  await expect(page.getByRole('alert')).toContainText('这张图打不开');
  await page.locator('input[type=file]').setInputFiles(picture);
  const crop = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '调整头像' }) }).last();
  await expect(crop).toContainText('圆框里的部分会变成你的头像');
  await crop.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('heading', { name: '调整头像' })).toHaveCount(0);
  expect(uploaded).toBeNull();
  await page.locator('input[type=file]').setInputFiles(picture);
  await crop.getByRole('button', { name: '保存' }).click();
  // That was the only Save it takes.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect([...uploaded!.subarray(0, 3)]).toEqual([0xff, 0xd8, 0xff]);
  expect(account.avatar).toBe(mine);
});

test('a guest picks a character for a room, and cannot upload', async ({ page }) => {
  await page.goto('/new');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '换头像' }).click();
  await page.getByRole('button', { name: '骑士', exact: true }).click();
  await expect(page.getByRole('button', { name: '上传图片' })).toHaveCount(0);
  await page.getByRole('button', { name: '开房' }).click();
  await expect(page).toHaveURL(/\/r\/\d{4}/);
  await page.getByRole('button', { name: '3 号，空位', exact: true }).click();
  await expect(page.locator('img[src="/avatars/knight.webp"]')).toBeVisible();
});
