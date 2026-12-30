import { expect, test, type Locator } from '@playwright/test';
import { stepper } from './helpers.ts';

/** Set SHOTS to a folder to keep pictures of the screens on the way. */
const shots = process.env.SHOTS;

/** Shows another player's phone, once its seat says so. */
async function showPhone(seat: Locator) {
  await seat.click();
  await expect(seat).toHaveAttribute('aria-pressed', 'true');
}

test('the Treasure Master picks a card, uses it, and has to change the next night', async ({ page }) => {
  test.setTimeout(240_000);
  const shot = async (name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
  const step = await stepper(page);
  await page.goto('/test');
  const board = page.getByRole('radio', { name: /盗宝大师/ });
  await board.check();
  await expect(page.getByText(/12 人 · 4 狼 4 神 4 民/).first()).toBeVisible();
  await board.scrollIntoViewIfNeeded();
  await shot('1-list');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  // The page before has these buttons too, one for each board.
  await expect(page.getByRole('button', { name: '开始游戏' })).toBeVisible();
  await page.getByRole('button', { name: '板子说明' }).first().click();
  const guide = page.getByRole('dialog');
  await expect(guide.getByText('第一夜狼人只互相认识', { exact: false })).toBeVisible();
  await shot('2-guide');
  for (const [i, name] of ['盗宝大师', '毒师', '蒙面人'].entries()) {
    await guide.getByRole('heading', { name, level: 4 }).scrollIntoViewIfNeeded();
    await shot(`3-guide-${i}`);
  }
  await guide.getByRole('button', { name: '关闭' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();

  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const watch = (role: RegExp) => showPhone(seats.getByRole('button', { name: role }).first());
  const to = async (name: string | RegExp) => {
    const heading = main.getByRole('heading', { name });
    for (let i = 0; i < 60 && !(await heading.count()); i++) await step();
    await expect(heading).toBeVisible();
  };
  await watch(/盗宝大师/);
  await to('今晚用哪张身份？');
  await expect(main.getByText('明晚必须换一张')).toBeVisible();
  await shot('4-pick');
  const cards = main.getByRole('button', { name: /^(通灵师|毒师|蒙面人|猎人|摄梦人|狼人|平民)$/ });
  await expect(cards).toHaveCount(3);
  const god = main.getByRole('button', { name: /^(通灵师|毒师|蒙面人|猎人|摄梦人)$/ });
  const name = (await god.textContent())!;
  await god.click();
  await shot('5-picked');
  await main.getByRole('button', { name: '确定' }).click();
  await expect(main.getByRole('heading', { name: new RegExp(`是${name}`) })).toBeVisible();
  await shot('6-used');

  await watch(/狼王/);
  await to('第一夜不能刀人');
  await expect(main.getByText('第二夜起刀人')).toBeVisible();
  await shot('7-wolves');

  // The others vote and use their skills by chance, so he may be out by now. Then deal again.
  const stage = () => page.evaluate(() => document.documentElement.dataset.stage ?? '');
  const asked = main.getByRole('heading', { name: '今晚用哪张身份？' });
  let deal = 0;
  for (; deal < 6; deal++) {
    if (deal) {
      await page.getByRole('button', { name: '重新发身份' }).click();
      await expect.poll(stage).toContain(':cards:');
    }
    await watch(/盗宝大师/);
    while (!(await stage()).includes('night:2:act:treasureMaster')) await step();
    if (await asked.count()) break;
  }
  await expect(asked).toBeVisible();
  const last = (await main.getByText(/昨晚是/).textContent())!.match(/昨晚是([^，]+)/)![1]!;
  if (!deal) expect(last).toBe(name);
  await expect(cards).toHaveCount(2);
  await expect(main.getByRole('button', { name: last, exact: true })).toHaveCount(0);
  await shot('8-second-night');
});
