import { expect, test, type Page } from '@playwright/test';
import { stepper } from './helpers.ts';

const shots = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

test('in Shadow Spies you see the next player’s role, talk twice, vote, and guess at night who you are', async ({ page }) => {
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
  const to = async (seat: number) => { await seats.getByRole('button').nth(seat - 1).click(); };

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

  // The day comes first, with two talks.
  await next();
  await expect(page.getByRole('heading', { name: '第一轮发言' })).toBeVisible();
  await expect(page.getByText('第 1 天').first()).toBeVisible();
  await expect(page.getByText('第 1 夜')).toHaveCount(0);
  await shot(page, 'guess-talk1');
  await next();
  await expect(page.getByRole('heading', { name: '第二轮发言' })).toBeVisible();
  await expect(page.getByText('每人必须告诉下家一个身份，真假都可以。')).toBeVisible();
  await shot(page, 'guess-talk2');
  await shot(screen, 'guess-screen-talk2');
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
  await expect(page.getByRole('heading', { name: '你觉得自己是狼人吗？' })).toBeVisible();
  await shot(page, 'guess-night-ask');
  const yes = page.getByRole('button', { name: '是，我要睁眼' });
  const confirm = page.getByRole('button', { name: '确定', exact: true });
  await expect(confirm).toBeDisabled();
  await yes.click();
  await shot(page, 'guess-night-confirm');
  await confirm.click();
  await expect(page.getByText('你睁错了眼，天亮时出局')).toBeVisible();
  await shot(page, 'guess-night-wrong');

  await next();
  await next();
  await expect(title).toHaveText('女巫');
  await to(witch);
  // The simulated Witch may have woken by herself.
  const right = page.getByText('睁对了，你就是女巫');
  await expect(yes.or(right)).toBeVisible();
  if (await yes.isVisible()) { await yes.click(); await confirm.click(); }
  await expect(right).toBeVisible();
  await shot(page, 'guess-night-right');
});

test('the host can build a Shadow Spies board, only with roles that fit', async ({ page }) => {
  await page.goto('/new');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  await page.getByRole('button', { name: '骑士', exact: true }).click();
  await page.getByRole('checkbox', { name: /谍影重重玩法/ }).check();
  await expect(page.getByRole('button', { name: '骑士', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '守卫', exact: true }).click();
  await expect(page.getByText(/没有警长，每天两轮发言/)).toBeVisible();
  await shot(page, 'guess-custom');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开房', exact: true }).click();
  await expect(page.getByText(/自定义谍影重重 3 狼 4 神 2 民/)).toBeVisible();
});
