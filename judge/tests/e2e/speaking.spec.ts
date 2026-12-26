import { expect, test, type Locator, type Page } from '@playwright/test';
import { stepper } from './helpers.ts';

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

test('the host lets the talk start next to who died, and the sheriff picks the side', async ({ page }) => {
  test.setTimeout(120_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '房间设置' }).click();
  const rule = (name: string) => page.getByRole('dialog').getByRole('button', { name, exact: true });
  await expect(rule('警左警右')).toHaveAttribute('aria-pressed', 'true');
  await rule('死左死右').click();
  await expect(rule('死左死右')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('已保存')).toBeVisible();
  await shot(page, 'speaking-setting');
  await page.getByRole('button', { name: '好了' }).click();
  await expect(page.getByText('发言顺序：死左死右')).toBeVisible();
  await shot(page, 'speaking-lobby');
  await page.getByRole('button', { name: '开始游戏' }).click();

  // The simulated pack kills one player at random, and nobody else interferes. Everyone votes for this wolf.
  const main = page.getByRole('main');
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  const as = async (seat: string) => {
    const phone = seats.getByRole('button', { name: new RegExp(`^${seat} `) });
    await phone.click();
    await expect(phone).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('header').getByText(new RegExp(`^${seat} 号`))).toBeVisible();
  };
  const reach = async (found: Locator) => {
    for (let i = 0; i < 40 && !(await found.isVisible()); i++) await step();
    await expect(found).toBeVisible();
  };
  await expect(seats.getByRole('button')).toHaveCount(12);
  const runner = (await seats.getByRole('button', { name: /狼人/ }).first().textContent())!.match(/^\d+/)![0];
  await reach(button('上警'));
  await as(runner);
  await button('上警').click();
  await expect(button('上警')).toHaveAttribute('aria-pressed', 'true');
  const vote = main.getByRole('heading', { name: '选谁当警长？' });
  const order = main.getByRole('heading', { name: /^\d+ 号警长选发言顺序$/ });
  await reach(vote.or(order));
  for (let seat = 1; seat <= 12 && (await vote.isVisible()); seat++) {
    await as(String(seat));
    if (!(await button('弃票').isVisible())) continue;
    await main.getByRole('button', { name: new RegExp(`^${runner} 号(，|$)`) }).click();
    await expect(main.getByText(`你已投给 ${runner} 号`)).toBeVisible();
    break;
  }
  await reach(order);
  await as((await order.textContent())!.match(/\d+/)![0]);
  const choice = main.getByRole('button', { name: /^死左（顺时针），\d+ 号先发言$/ });
  await expect(choice).toBeVisible();
  await shot(page, 'speaking-choice');
  await choice.click();
  await expect(page.getByText(/警长选择死左，顺时针 \d+ 号开始发言/)).toBeVisible();
  await shot(page, 'speaking-record');
});
