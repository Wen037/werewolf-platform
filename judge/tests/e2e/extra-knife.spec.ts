import { expect, test } from '@playwright/test';
import { stepper } from './helpers.ts';

/** Set SHOTS to a folder to keep pictures of the screens on the way. */
const shots = process.env.SHOTS;

test('the Hidden Wolf who learned from a Werewolf uses the extra kill on their own turn, then kills with the Werewolves', async ({ page }) => {
  test.setTimeout(150_000);
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByRole('radio', { name: /自定义板子/ }).check();
  await page.getByRole('button', { name: '觉醒隐狼', exact: true }).click();
  await page.getByRole('button', { name: '狼人减少', exact: true }).click();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();

  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const watch = async (role: RegExp) => {
    const seat = seats.getByRole('button', { name: role }).first();
    await seat.click();
    await expect(seat).toHaveAttribute('aria-pressed', 'true');
    return (await seat.textContent())!.match(/\d+/)![0];
  };
  const to = async (name: string | RegExp) => {
    const heading = main.getByRole('heading', { name });
    for (let i = 0; i < 60 && !(await heading.count()); i++) await step();
    await expect(heading).toBeVisible();
  };
  const pick = async (seat: string) => {
    await main.getByRole('button', { name: new RegExp(`^${seat} 号(，|$)`) }).click();
    await main.getByRole('button', { name: '确定' }).click();
  };

  const wolf = await watch(/ 狼人/);
  const villager = await watch(/平民/);
  const seer = await watch(/预言家/);
  await watch(/觉醒隐狼/);
  await to('今晚模仿谁？');
  await pick(wolf);
  // Nobody leaves in the first night, so that everyone who is picked later is still there.
  await watch(/ 狼人/);
  await to('今晚刀谁？');
  await main.getByRole('button', { name: '空刀' }).click();
  await main.getByRole('button', { name: '确定' }).click();
  await to(/天亮了/);
  await page.getByRole('button', { name: '技能' }).click();
  await page.getByRole('button', { name: '自爆' }).click();
  await shot('0-boom');

  await watch(/觉醒隐狼/);
  await to('额外狼刀：刀谁？');
  await shot('1-own-turn');
  await pick(seer);
  await expect(main.getByRole('heading', { name: `额外狼刀已刀 ${seer} 号` })).toBeVisible();
  await shot('2-used');
  await to('今晚刀谁？');
  await shot('3-wolves');
  await pick(villager);
  await expect(main.getByRole('heading', { name: `今晚刀 ${villager} 号` })).toBeVisible();
  await shot('4-both');
});
