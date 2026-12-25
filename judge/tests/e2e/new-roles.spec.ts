import { expect, test } from '@playwright/test';
import { stepper } from './helpers.ts';

/** Set SHOTS to a folder to keep pictures of the screens on the way. */
const shots = process.env.SHOTS;

test('the roles for custom boards are picked, act at night and by day', async ({ page }) => {
  test.setTimeout(120_000);
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  for (let i = 9; i < 12; i++) await page.getByRole('button', { name: '人数增加' }).click();
  const pick = (name: string) => page.getByRole('button', { name, exact: true }).click();
  for (const name of ['预言家', '女巫', '猎人', '觉醒白狼王', '白狼王', '觉醒守卫', '乌鸦', '子狐', '河豚', '羊驼', '咒狐']) {
    const on = await page.getByRole('button', { name, exact: true }).getAttribute('aria-pressed');
    if (!(on === 'true' && name === '预言家')) await pick(name);
  }
  await expect(page.getByRole('region', { name: '第三方' })).toContainText('有一方获胜时你还在场');
  await page.getByRole('region', { name: '第三方' }).scrollIntoViewIfNeeded();
  await shot('1-pick');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await expect(page.getByText(/自定义 3 狼 5 神 3 民 1 第三方/)).toBeVisible();
  await page.getByRole('button', { name: '板子说明' }).first().click();
  await page.getByRole('dialog').getByRole('heading', { name: '河豚' }).scrollIntoViewIfNeeded();
  await shot('2-guide');
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();

  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const watch = (role: string) => seats.getByRole('button', { name: new RegExp(`\\d+ ?号?.*${role}`) }).first().click();
  const seatOf = async (role: string) => (await seats.getByRole('button', { name: new RegExp(role) }).first().textContent())!.match(/\d+/)![0];
  const on = (n: string) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  const to = async (name: string | RegExp) => {
    const heading = main.getByRole('heading', { name });
    for (let i = 0; i < 60 && !(await heading.count()); i++) await step();
    await expect(heading).toBeVisible();
  };
  const fish = await seatOf('河豚');
  await watch('乌鸦');
  await to('今晚诅咒谁？');
  await on(fish).click();
  await expect(main.getByText('已选').first()).toBeVisible();
  await shot('3-crow');

  // The pack goes with the tester's wolf, so none of the players who act later is gone.
  await watch('白狼王');
  await to('今晚刀谁？');
  await on(await seatOf('羊驼')).click();
  await step();

  await to('白天发言');
  await watch('觉醒白狼王');
  await page.getByRole('button', { name: '技能', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('让他自爆出局，可以选自己');
  await shot('4-induce');
  await page.getByRole('dialog').getByRole('button', { name: '关闭' }).click();
  await watch('觉醒守卫');
  await page.getByRole('button', { name: '技能', exact: true }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: `${await seatOf('乌鸦')} 号` }).click();
  await sheet.getByRole('button', { name: '守护' }).click();
  await page.getByRole('button', { name: '技能', exact: true }).click();
  await expect(sheet).toContainText('今天守着');
  await sheet.getByRole('button', { name: '关闭' }).click();

  await to('放逐投票');
  await watch('乌鸦');
  await on(fish).click();
  await expect(main.getByText(`你已投给 ${fish} 号`)).toBeVisible();
  await step();
  await expect(main.locator('[data-extra]').first()).toHaveText('+1');
  await shot('5-votes');
  await to('天黑前，要用技能吗？');
  await watch('河豚');
  await shot('6-dusk');
  await main.getByRole('button', { name: '技能', exact: true }).click();
  await shot('7-sting');
  await sheet.getByRole('button', { name: '翻牌' }).click();
  await expect(main.getByText(/翻牌，是河豚/).first()).toBeVisible();
  await shot('8-news');
});
