import { expect, test, type Page } from '@playwright/test';
import { device, scan, stepper } from './helpers.ts';

const custom = async (page: Page, path: string) => {
  await page.goto(path);
  await page.getByRole('radio', { name: /自定义板子/ }).check();
};

test('the host puts a board together, and the players see who is in it', async ({ page, browser }) => {
  await custom(page, '/new');
  const count = (name: string) => page.getByRole('status', { name, exact: true });
  await expect(count('人数')).toHaveText('9');
  await page.getByRole('button', { name: '人数增加' }).click();
  // A special wolf takes the place of a plain one, so the number of wolves stays.
  await page.getByRole('button', { name: '狼美人', exact: true }).click();
  await expect(count('狼人')).toHaveText('3');
  await page.getByRole('button', { name: '猎人' }).click();
  await page.getByRole('button', { name: '骑士', exact: true }).click();
  await expect(count('人数')).toHaveText('10');

  await page.getByLabel('你的名字').fill('房主');
  const open = page.getByRole('button', { name: '开房', exact: true });
  await page.getByRole('button', { name: '警犬' }).click();
  await expect(page.getByRole('alert')).toHaveText('警犬要和侦探一起用。');
  await expect(open).toBeDisabled();
  await page.getByRole('button', { name: '警犬' }).click();
  await open.click();

  const cast = '10 人：狼人×2、狼美人、预言家、女巫、骑士、平民×4';
  await expect(page.getByText(cast)).toBeVisible();
  const sub = await page.getByText(/^密码 \d{3}/).textContent();
  expect(sub).toContain('自定义 3 狼 3 神 4 民');
  const friend = await device(browser);
  await scan(friend, { code: page.url().match(/\/r\/(\d{4})/)![1]!, password: sub!.match(/\d{3}/)![0] }, '小满');
  await expect(friend.getByText(cast)).toBeVisible();
  await expect(friend.getByRole('button', { name: '10 号，空位' })).toBeVisible();

  // The next room starts from the same board.
  await page.goto('/');
  await custom(page, '/new');
  await expect(page.getByRole('button', { name: '骑士', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('two White Wolf Kings: the buttons for more are there once the wolf is chosen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await custom(page, '/test');
  const king = page.getByRole('button', { name: '白狼王', exact: true });
  const more = page.getByRole('button', { name: '白狼王增加', exact: true });
  const less = page.getByRole('button', { name: '白狼王减少', exact: true });
  const count = (name: string) => page.getByRole('status', { name, exact: true });
  await expect(more).toHaveCount(0);
  await king.click();
  await expect(count('白狼王')).toHaveText('1');
  await more.click();
  await expect(count('白狼王')).toHaveText('2');
  await expect(count('狼人')).toHaveText('3');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  // The last one taken away turns it off, and so does a tap on the name, however many there are.
  await less.click();
  await less.click();
  await expect(king).toHaveAttribute('aria-pressed', 'false');
  await expect(more).toHaveCount(0);
  await king.click();
  await more.click();
  await king.click();
  await expect(page.getByText('9 人：狼人×3、')).toBeVisible();
  await king.click();
  await more.click();
  // There is one Nightmare at most.
  await page.getByRole('button', { name: '梦魇', exact: true }).click();
  await expect(page.getByRole('button', { name: '梦魇增加' })).toHaveCount(0);

  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText(/^9 人：.*白狼王×2/)).toBeVisible();
});

test('18 players fit a small phone and a laptop screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await custom(page, '/test');
  for (let i = 9; i < 18; i++) await page.getByRole('button', { name: '人数增加' }).click();
  await expect(page.getByRole('button', { name: '人数增加' })).toBeDisabled();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText('人齐了', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const start = page.getByRole('button', { name: '开始游戏' });
  await expect(start).toBeInViewport({ ratio: 1 });

  const opened = page.waitForEvent('popup');
  await page.getByRole('button', { name: '开大屏' }).click();
  const screen = await opened;
  await screen.setViewportSize({ width: 1366, height: 650 });
  await start.click();
  await expect(screen.getByRole('heading', { name: '请看自己的身份' })).toBeVisible();
  await expect(screen.getByRole('button', { name: '打开声音' })).toBeInViewport({ ratio: 1 });
});

test('6 players fit a small phone, through the first night', async ({ page }) => {
  const next = await stepper(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await custom(page, '/test');
  await page.getByRole('button', { name: '猎人' }).click();
  await page.getByRole('button', { name: '狼人减少' }).click();
  for (let i = 9; i > 6; i--) await page.getByRole('button', { name: '人数减少' }).click();
  await expect(page.getByRole('button', { name: '人数减少' })).toBeDisabled();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText('6 人：狼人×2、预言家、女巫、平民×2')).toBeVisible();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const title = page.getByRole('main').locator('..').locator('header');
  for (const step of ['狼人', '女巫', '预言家']) {
    while (!(await title.textContent())!.includes(`当前阶段：${step}`)) await next();
    await page.getByRole('button', { name: /正在行动/ }).first().click();
    // The button each role needs last has to be on screen.
    await expect(page.getByRole('main').getByRole('button', { name: step === '预言家' ? /^确定$/ : step === '女巫' ? /^毒药$/ : /^空刀$/ })).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});

test('two cards each: the host sets the real number of players, and everyone gets two cards', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await custom(page, '/test');
  const count = (name: string) => page.getByRole('status', { name, exact: true });
  await page.getByRole('button', { name: '金宝宝', exact: true }).click();
  await expect(count('人数')).toHaveText('9');
  await expect(page.getByText('9 人 · 18 张牌：')).toBeVisible();
  await expect(page.getByRole('button', { name: '复刻牌', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: '觉醒石像鬼', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '狼人增加' }).click();
  for (let i = 9; i > 6; i--) await page.getByRole('button', { name: '人数减少' }).click();
  await expect(page.getByText('6 人 · 12 张牌：')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveText('狼人牌太多，最多是人数的一半。');
  await page.getByRole('button', { name: '狼人减少' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText('6 人 · 12 张牌：')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(page.getByRole('button', { name: '交换先后' })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('two cards each: after losing one, a player still sees both, and which one is in use', async ({ page }) => {
  test.setTimeout(120_000);
  const next = await stepper(page);
  await custom(page, '/test');
  await page.getByRole('button', { name: '金宝宝', exact: true }).click();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const news = page.getByRole('log').getByText(/第一张身份阵亡，使用第二身份。/).first();
  while (!(await news.isVisible())) await next();
  const seat = (await news.textContent())!.match(/\d+/)![0];
  await page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button', { name: new RegExp(`^${seat} `) }).click();
  await expect(news).toContainText(`${seat} 号（你）第一张身份阵亡，使用第二身份。`);
  for (const [width, height] of [[412, 839], [320, 568]] as const) {
    await page.setViewportSize({ width, height });
    await page.getByRole('button', { name: '看身份' }).hover();
    await page.mouse.down();
    await expect(page.locator('[data-state="gone"]')).toContainText('已阵亡');
    await expect(page.locator('[data-state="inUse"]')).toContainText('生效中');
    await expect(page.locator('[data-state="inUse"]')).toBeInViewport({ ratio: 1 });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/two-cards-${width}.png` });
    await page.mouse.up();
  }
});

test('each way to play keeps the board the host put together for it', async ({ page }) => {
  // A board from before each way had its own.
  const mine = 'custom:two:wolf2-seer1-witch1-hunter1-guard1-villager6';
  await page.addInitScript((id) => { if (!localStorage.getItem('customBoard')) localStorage.setItem('customBoard', id); }, mine);
  await custom(page, '/test');
  const cast = page.getByText('6 人 · 12 张牌：狼人×2、预言家、女巫、猎人、守卫、平民×6');
  const mode = (name: string) => page.getByRole('button', { name, exact: true });
  await expect(cast).toBeVisible();
  await mode('普通').click();
  await mode('骑士').click();
  await mode('谍影重重').click();
  await mode('金宝宝').click();
  await expect(cast).toBeVisible();
  // Also in a new visit, after the last board was one of another way.
  await mode('普通').click();
  await expect(mode('骑士')).toHaveAttribute('aria-pressed', 'true');
  await custom(page, '/test');
  await expect(mode('普通')).toHaveAttribute('aria-pressed', 'true');
  await mode('金宝宝').click();
  await expect(cast).toBeVisible();
  // Too many wolves for a moment does not lose the board either.
  await page.getByRole('button', { name: '狼人增加' }).click();
  await page.getByRole('button', { name: '狼人增加' }).click();
  await expect(page.getByRole('alert')).toHaveText('狼人牌太多，最多是人数的一半。');
  await mode('普通').click();
  await mode('金宝宝').click();
  await expect(page.getByText('6 人 · 12 张牌：狼人×3、')).toBeVisible();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText('6 人 · 12 张牌：狼人×3、')).toBeVisible();
});

test('on a big custom board on a small phone, what each role does is in reach all day', async ({ page }) => {
  test.setTimeout(90_000);
  const next = await stepper(page);
  await page.setViewportSize({ width: 360, height: 600 });
  await custom(page, '/test');
  for (let i = 9; i < 18; i++) await page.getByRole('button', { name: '人数增加' }).click();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const link = page.getByRole('button', { name: /：板子说明和角色介绍$/ });
  await expect(link).toBeInViewport({ ratio: 1 });
  const title = page.getByRole('main').locator('..').locator('header');
  while (!/第 \d+ 天/.test((await title.textContent())!)) await next();
  await expect(link).toBeInViewport({ ratio: 1 });
  await link.click();
  await expect(page.getByRole('dialog').getByText('每晚查验')).toBeVisible();
  // Every line wraps, so nothing is cut off on the right.
  expect(await page.getByRole('dialog').locator('> div').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
});
