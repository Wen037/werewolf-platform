import { expect, test, type Page } from '@playwright/test';

/** Small phones, phones with the browser's bars showing, and a short desktop window. */
const sizes = [[320, 568], [375, 553], [390, 664], [412, 732], [1280, 620]] as const;

/** The main button must be on screen without scrolling. */
async function expectMainButton(page: Page, name: RegExp) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByRole('main').getByRole('button', { name }), `${width}×${height}`).toBeInViewport({ ratio: 1 });
  }
}

for (const board of ['觉醒隐狼', '双身份']) {
  test(`the main button stays on screen: ${board}`, async ({ page }) => {
    await page.goto('/test');
    await page.getByRole('radio', { name: new RegExp(board) }).first().check();
    await page.getByLabel('你的名字').fill('房主');
    await page.getByRole('button', { name: '开测试房间' }).click();
    await expect(page.getByText('人齐了')).toBeVisible();
    await expectMainButton(page, /^开始游戏$/);

    await page.getByRole('button', { name: '开始游戏' }).click();
    const seats = page.getByRole('group', { name: '切换到谁的手机' });
    await expect(seats).toBeVisible();
    await expectMainButton(page, /^记住了$/);

    const next = page.getByRole('button', { name: '下一步' });
    const title = page.getByRole('main').locator('..').locator('header');
    const acting = seats.getByRole('button', { name: /正在行动/ });
    // A step's closing words keep its title, but not the help text.
    const now = async () => `${await title.textContent()} ${(await page.getByRole('main').locator('p').allTextContents()).join(' ')}`;
    const steps = new Set<string>();
    while (!/第 \d+ 天/.test((await title.textContent())!)) {
      const before = await now();
      await next.click();
      await expect.poll(now).not.toBe(before);
      if (!(await acting.count())) continue;
      await acting.first().click();
      await expect(page.getByRole('main')).not.toContainText('正在行动，请等待');
      const confirm = /^(确定|请闭眼|已确定)$/;
      if (await page.getByRole('main').getByRole('button', { name: confirm }).count()) await expectMainButton(page, confirm);
      steps.add((await title.textContent())!);
    }
    await expectMainButton(page, /^请等待$/);
    // With two cards each, a role dealt as someone's second card does not act yet, so the deal decides how many steps there are.
    expect(steps.size).toBeGreaterThan(board === '双身份' ? 0 : 2);
  });
}

test('the big screen fits a laptop, with its sound button', async ({ page }) => {
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  const opened = page.waitForEvent('popup');
  await page.getByRole('button', { name: '开大屏' }).click();
  const screen = await opened;
  const fits = async () => {
    for (const [width, height] of [[1280, 720], [1366, 650]] as const) {
      await screen.setViewportSize({ width, height });
      await expect(screen.getByRole('button', { name: '打开声音' }), `${width}×${height}`).toBeInViewport({ ratio: 1 });
    }
  };
  await fits();
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(screen.getByRole('heading', { name: '请看自己的身份' })).toBeVisible();
  await fits();
});
