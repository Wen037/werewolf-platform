import { expect, test, type Page } from '@playwright/test';

/** A large JPEG, 4000 wide and 3000 high, whose camera was held sideways: it must be shown turned a quarter. Its left half is red and its right half blue. */
async function sidewaysPhoto(page: Page): Promise<Buffer> {
  const plain = Buffer.from(await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 4000;
    canvas.height = 3000;
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#f00';
    pen.fillRect(0, 0, 2000, 3000);
    pen.fillStyle = '#00f';
    pen.fillRect(2000, 0, 2000, 3000);
    return canvas.toDataURL('image/jpeg').split(',')[1]!;
  }), 'base64');
  // Exif with one entry: orientation 6.
  const exif = Buffer.from('ffe1002245786966000049492a00080000000100120103000100000006000000' + '00000000', 'hex');
  return Buffer.concat([plain.subarray(0, 2), exif, plain.subarray(2)]);
}

test('drags and zooms a phone photo, and saves what is in the circle', async ({ page }) => {
  let uploaded: Buffer | null = null;
  await page.route('**/api/me', (r) => r.fulfill(r.request().method() === 'PUT' ? { status: 204 } : { json: { signIn: true, google: true, email: true, account: { name: '小满', avatar: 'b', google: false, googleAvatar: null, named: true, admin: false } } }));
  await page.route('**/api/posts?*', (r) => r.fulfill({ json: { posts: [], more: false } }));
  await page.route('**/api/pictures', (r) => {
    uploaded = r.request().postDataBuffer();
    return r.fulfill({ json: { avatar: `pic:${'ab'.repeat(16)}` } });
  });
  await page.route('**/api/pictures/*', (r) => r.fulfill({ path: 'public/avatars/dog.webp' }));
  await page.goto('/board');
  const photo = await sidewaysPhoto(page);

  const colours = async () => page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(data)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = picture.width;
    canvas.height = picture.height;
    const pen = canvas.getContext('2d')!;
    pen.drawImage(picture, 0, 0);
    const at = (y: number) => { const [r, , b] = pen.getImageData(128, y, 1, 1).data; return r! > b! ? 'red' : 'blue'; };
    return { width: picture.width, height: picture.height, top: at(10), bottom: at(245) };
  }, `data:image/jpeg;base64,${uploaded!.toString('base64')}`);
  const choose = async () => {
    await page.getByRole('banner').getByRole('button', { name: '小满' }).click();
    await page.getByRole('button', { name: '换头像' }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: photo });
    await expect(page.getByRole('heading', { name: '调整头像' })).toBeVisible();
  };
  const crop = page.getByRole('dialog').last();
  const frame = page.getByRole('group', { name: '拖动图片换位置' });
  /** The circle never shows anything but the photo. */
  const full = async () => {
    const circle = (await frame.locator('[data-circle]').boundingBox())!;
    const shown = (await frame.locator('canvas').boundingBox())!;
    expect(shown.x).toBeLessThan(circle.x + 1);
    expect(shown.y).toBeLessThan(circle.y + 1);
    expect(shown.x + shown.width).toBeGreaterThan(circle.x + circle.width - 1);
    expect(shown.y + shown.height).toBeGreaterThan(circle.y + circle.height - 1);
  };
  const save = async () => {
    await crop.getByRole('button', { name: '保存' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };

  await choose();
  const shown = (await frame.locator('canvas').boundingBox())!;
  expect(shown.height / shown.width).toBeCloseTo(4 / 3, 1);
  await save();
  expect(uploaded!.length).toBeLessThan(200_000);
  // Turned the right way up, red is above blue.
  expect(await colours()).toEqual({ width: 256, height: 256, top: 'red', bottom: 'blue' });

  await choose();
  const zoom = page.getByRole('slider', { name: '大小' });
  await zoom.fill('130');
  const box = (await frame.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  const pullDown = async () => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 900, { steps: 4 });
    await page.mouse.up();
    await full();
  };
  await pullDown();
  await zoom.fill('70');
  await full();
  await zoom.fill('130');
  await pullDown();
  await save();
  expect(await colours()).toMatchObject({ top: 'red', bottom: 'red' });

  // Two fingers.
  await choose();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', apart?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: apart === undefined ? [] : [{ x: x - apart, y, id: 0 }, { x: x + apart, y, id: 1 }] });
  await touch('touchStart', 50);
  await touch('touchMove', 55);
  await touch('touchMove', 60);
  await touch('touchEnd');
  await expect(zoom).toHaveValue(/^1(1\d|2\d)$/);
  await full();
});
