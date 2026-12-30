import { expect, test, type Page } from '@playwright/test';
import { stepper } from './helpers.ts';

const shots = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

test('in Shadow Spies you see the next player’s role, talk, vote, and guess at night who you are', async ({ page }) => {
  test.setTimeout(60_000);
  const next = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /谍影重重/ }).check();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: '开大屏' }).click();
  const screen = await popup;
  await page.getByRole('button', { name: '开始游戏' }).click();
  await expect(screen.getByRole('heading', { name: '请看下家的身份' })).toBeVisible();
  await shot(screen, 'guess-screen-cards');

  // The bar for the tester names everyone's real role.
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const roles = (await seats.getByRole('button').allTextContents()).map((x) => x.replace(/^\d+ | ·.*$/g, '').trim());
  // The other phone only shows once the server has answered. A tap before that lands on the old one.
  const to = async (seat: number) => {
    await seats.getByRole('button').nth(seat - 1).click();
    await expect(seats.getByRole('button').nth(seat - 1)).toHaveAttribute('aria-pressed', 'true');
  };

  await to(1);
  await expect(page.getByText('下家的身份', { exact: true })).toBeVisible();
  const card = page.getByRole('button', { name: /按住看身份/ });
  await card.focus();
  await page.keyboard.down('Enter');
  await expect(card).toContainText(`2 号的身份是${roles[1]}`);
  await expect(card).toContainText('你自己的身份看不到');
  await expect(card).not.toContainText('阵营');
  await shot(page, 'guess-card');
  await page.keyboard.up('Enter');

  // The day comes first, and the judge says who starts.
  // Two quick taps do not skip the talk.
  await page.getByRole('button', { name: '下一步' }).dblclick();
  await expect(page.getByRole('heading', { name: '白天发言' })).toBeVisible();
  await expect(page.getByText(/随机由 \d 号(（你）)?[顺逆]时针开始发言。/)).toBeVisible();
  await expect(page.getByText('第 1 天').first()).toBeVisible();
  await expect(page.getByText('第 1 夜')).toHaveCount(0);
  // It only ends when the host says so.
  const ask = page.getByRole('dialog');
  if (!(await ask.isVisible())) await page.getByRole('button', { name: '下一步' }).click();
  await expect(ask.getByText('下一阶段：放逐投票')).toBeVisible();
  await ask.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('heading', { name: '白天发言' })).toBeVisible();
  await shot(page, 'guess-talk');
  await next();
  await expect(page.getByRole('heading', { name: '放逐投票' })).toBeVisible();

  // Out goes a villager, so that nobody has won.
  const [out, wrong] = roles.flatMap((r, i) => (r === '平民' ? [i + 1] : [])) as [number, number];
  const witch = roles.indexOf('女巫') + 1;
  await page.getByRole('button', { name: new RegExp(`^${out} 号`) }).last().click();
  const title = screen.getByRole('heading', { level: 1 });
  for (let i = 0; i < 12 && (await title.textContent()) !== '狼人'; i++) await next();
  await expect(title).toHaveText('狼人');
  await to(wrong);
  const wake = page.getByRole('button', { name: '睁眼', exact: true });
  await expect(wake).toBeVisible();
  await shot(page, 'guess-night-ask');
  await shot(screen, 'guess-screen-night');
  // One tap, and the answer is there.
  await wake.click();
  await expect(page.getByText('你猜错了，出局')).toBeVisible();
  await shot(page, 'guess-night-wrong');

  // The wolves act after the countdown, and can still choose whoever was wrong.
  await next();
  await expect(screen.getByText('狼人请行动。')).toBeVisible();
  const wolf = seats.getByRole('button', { name: /正在行动/ }).first();
  if (await wolf.count()) {
    await wolf.click();
    await expect(seats.getByRole('button', { pressed: true })).toHaveText(/正在行动/);
    const target = page.getByRole('main').getByRole('button', { name: new RegExp(`^${wrong} 号`) });
    await target.click();
    await expect(target.locator('[data-mark=knife]')).toBeVisible();
    await shot(page, 'guess-night-wolf');
  }

  await next();
  await next();
  await expect(title).toHaveText('女巫');
  await to(witch);
  // The simulated Witch may have woken by herself.
  const right = page.getByText('你猜对了，你是女巫');
  await expect(wake.or(right)).toBeVisible();
  if (await wake.isVisible()) await wake.click();
  await expect(right).toBeVisible();
  await expect(page.getByRole('heading', { name: '倒数结束后行动' })).toBeVisible();
  await shot(page, 'guess-night-right');
  await next();
  await expect(page.getByRole('button', { name: '毒药' })).toBeVisible();
  await shot(page, 'guess-night-witch');
});

test('the host can build a Shadow Spies board, only with roles that fit', async ({ page }) => {
  await page.goto('/new');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  await page.getByRole('button', { name: '奇迹商人', exact: true }).click();
  await page.getByRole('button', { name: '谍影重重', exact: true }).click();
  await expect(page.getByRole('button', { name: '奇迹商人', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '守卫', exact: true }).click();
  await expect(page.getByText(/没有警长，第一天先发言两轮/)).toBeVisible();
  await shot(page, 'guess-custom');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开房', exact: true }).click();
  await expect(page.getByText(/自定义谍影重重 3 狼 4 神 2 民/)).toBeVisible();
});
