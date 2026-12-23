import { expect, test, type Page } from '@playwright/test';
import { openRoom } from './helpers.ts';

const shots = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

test('one person plays a test room from any seat, with the big screen open', async ({ page, request }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByRole('link', { name: /测试模式/ }).click();
  await shot(page, 'test-new');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText('12 / 12')).toBeVisible();

  // Tapping a simulated player's seat moves you there.
  await page.getByRole('button', { name: '5 号，Bot 5', exact: true }).click();
  await expect(page.getByRole('button', { name: '5 号，你', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '1 号，Bot 1', exact: true })).toBeVisible();
  await shot(page, 'test-lobby');

  // Nobody else can join as a player.
  const code = page.url().match(/\/r\/(\d{4})/)![1]!;
  const password = (await page.getByText(/^密码 \d{3}/).textContent())!.match(/\d{3}/)![0];
  const join = await request.post(`/api/rooms/${code}/join`, { data: { password, name: '甲', avatar: 'a1' } });
  expect(join.status()).toBe(403);

  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: '开大屏' }).click();
  const screen = await popup;
  await expect(screen.getByRole('heading', { name: '人齐了' })).toBeVisible();
  await expect(screen.getByText('测试模式')).toBeVisible();

  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await expect(seats.getByRole('button')).toHaveCount(12);
  await expect(seats.getByRole('button', { pressed: true })).toHaveText(/^5 /);
  await shot(page, 'test-cards');
  await expect(screen.getByRole('heading', { name: '请看自己的身份' })).toBeVisible();
  await expect(screen.getByRole('group')).toHaveCount(0);

  // Switching shows the other phone.
  await seats.getByRole('button', { name: /预言家/ }).click();
  await expect(seats.getByRole('button', { name: /预言家/ })).toHaveAttribute('aria-pressed', 'true');

  const next = page.getByRole('button', { name: '下一步' });
  const heading = screen.getByRole('heading', { level: 1 });
  const goTo = async (name: string) => {
    for (let i = 0; i < 20 && (await heading.textContent()) !== name; i++) {
      const before = await screen.locator('main').textContent();
      await next.click();
      await expect.poll(async () => (await screen.locator('main').textContent()) !== before).toBe(true);
    }
    await expect(heading).toHaveText(name);
  };
  await goTo('狼人');
  await seats.getByRole('button', { name: /狼人/ }).first().click();
  await expect(page.getByText('狼队频道')).toBeVisible();
  await shot(page, 'test-wolf');
  await shot(screen, 'test-screen');

  await goTo('预言家');
  await seats.getByRole('button', { name: /预言家/ }).click();
  await expect(page.getByRole('heading', { name: '今晚查谁？' })).toBeVisible();
  const wolf = (await seats.getByRole('button', { name: /狼人/ }).first().textContent())!.match(/^\d+/)![0];
  await page.getByRole('button', { name: `${wolf} 号`, exact: true }).click();
  await page.getByRole('button', { name: '确定' }).click();
  await expect(page.getByRole('heading', { name: `${wolf} 号是狼人` })).toBeVisible();
  await shot(page, 'test-seer');

  // The rest of the game, day by day, until somebody wins.
  const title = page.getByRole('heading', { level: 1 });
  await goTo('天亮了，竞选警长');
  await page.getByRole('button', { name: '上警', exact: true }).click();
  await expect(page.getByRole('button', { name: '已选好，等其他人' })).toBeVisible();
  await page.getByRole('button', { name: '技能' }).click();
  await expect(page.getByRole('heading', { name: '现在没有可以用的技能' })).toBeVisible();
  await page.getByRole('button', { name: '关闭' }).click();
  await goTo('法官公布');
  await expect(page.getByRole('status').getByText(/上警。$/)).toBeVisible();
  await expect(async () => {
    if (!(await next.isDisabled())) await next.click();
    await expect(next).toBeDisabled({ timeout: 100 });
  }).toPass({ timeout: 60_000, intervals: [50] });
  await expect(title).toHaveText(/胜利$/);
  await expect(page.getByText('你的得分')).toBeVisible();
  await shot(page, 'test-over');
  await page.getByRole('button', { name: '重新发身份' }).click();
  await expect(screen.getByRole('heading', { name: '请看自己的身份' })).toBeVisible();
});

test('a real room refuses every test action, even from its host', async ({ page }) => {
  const { code } = await openRoom(page);
  await expect(page.getByLabel('测试模式')).toHaveCount(0);
  const replies = await page.evaluate(async (room) => {
    const { token } = JSON.parse(localStorage.getItem('ticket:phone')!);
    const ws = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/rooms/${room}/ws`);
    const got: { type: string; error?: string; room?: object }[] = [];
    ws.onmessage = (e) => got.push(JSON.parse(e.data));
    await new Promise((done) => { ws.onopen = done; });
    for (const m of [{ type: 'hello', token }, { type: 'watch', seat: 2 }, { type: 'skipStage' }, { type: 'redeal' }]) ws.send(JSON.stringify(m));
    while (got.filter((m) => m.type === 'error').length < 3) await new Promise((r) => setTimeout(r, 50));
    ws.close();
    return got;
  }, code);
  expect(replies.filter((m) => m.type === 'error').map((m) => m.error)).toEqual(['badRequest', 'badRequest', 'badRequest']);
  for (const m of replies) if (m.room) expect(m.room).not.toHaveProperty('tester');
});
