import { expect, test, type Page } from '@playwright/test';
import { device, openRoom, scan } from './helpers.ts';

const shots = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

/** Holds the card, reads the role, lets go. */
async function peek(page: Page): Promise<string> {
  const card = page.getByRole('button', { name: /按住看身份/ });
  const box = (await card.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(page.getByText(/(狼人|好人)阵营/)).toBeVisible();
  const role = await page.locator('button strong.font-serif').first().textContent();
  if (['预言家', '狼人'].includes(role!)) await shot(page, `card-${role}`);
  await page.mouse.up();
  await expect(page.getByText(/(狼人|好人)阵营/)).toHaveCount(0);
  return role!;
}

test('12 phones play the first night', async ({ page: host, browser }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const room = await openRoom(host);
  const screen = await device(browser, true);
  await screen.goto('/');
  await screen.getByLabel('房间号').fill(room.code);
  await screen.getByLabel('密码').fill(room.password);
  await screen.getByRole('button', { name: /开大屏/ }).click();
  await host.getByRole('button', { name: '1 号，空位', exact: true }).click();
  const guests = await Promise.all(Array.from({ length: 11 }, () => device(browser)));
  await Promise.all(guests.map(async (page, i) => {
    await scan(page, room, `玩家${i + 2}`);
    await page.getByRole('button', { name: `${i + 2} 号，空位`, exact: true }).click();
  }));
  const phones = [host, ...guests];
  for (const p of [...phones, screen]) p.on('pageerror', (e) => errors.push(e.message));

  // The game cannot start until some device has the voice on.
  await expect(screen.getByRole('heading', { name: '人齐了' })).toBeVisible();
  await expect(host.getByText('开始前要先打开声音')).toBeVisible();
  await host.getByRole('button', { name: '开始游戏' }).click();
  await expect(host.getByRole('dialog').getByRole('button', { name: '打开声音' })).toBeVisible();
  await host.getByRole('button', { name: '关闭' }).last().click();
  await screen.getByRole('button', { name: '打开声音' }).click();
  await screen.getByRole('dialog').getByRole('button', { name: '打开声音' }).click();
  await screen.getByRole('button', { name: '关闭' }).last().click();
  await expect(host.getByText('开始前要先打开声音')).toHaveCount(0);

  await host.getByRole('button', { name: '房间设置' }).click();
  await shot(host, 'seconds');
  await host.getByRole('textbox', { name: '狼人（第一夜）' }).fill('20');
  await host.getByRole('textbox', { name: '狼人（第一夜）' }).press('Enter');
  for (const step of ['女巫', '预言家']) await host.getByRole('button', { name: `${step}增加` }).click();
  for (const step of ['狼人（第一夜）', '狼人（第二夜起）', '女巫', '预言家']) await expect(host.getByRole('textbox', { name: step })).toHaveValue('20');
  await host.getByRole('button', { name: '好了' }).click();
  await shot(host, 'lobby');

  await host.getByRole('button', { name: '开始游戏' }).click();
  await expect(screen.getByRole('heading', { name: '请看自己的身份' })).toBeVisible();
  await shot(host, 'card-covered');
  await shot(screen, 'screen-cards');
  const roles: string[] = [];
  for (const p of phones) roles.push(await peek(p));
  expect([...roles].sort()).toEqual([...Array(4).fill('狼人'), ...Array(4).fill('平民'), '预言家', '女巫', '猎人', '白痴'].sort());
  await Promise.all(phones.map((p) => p.getByRole('button', { name: '记住了' }).click()));

  const pagesOf = (role: string) => phones.filter((_, i) => roles[i] === role);
  const seatOf = (p: Page) => phones.indexOf(p) + 1;
  const wolves = pagesOf('狼人');
  const [witch] = pagesOf('女巫') as [Page];
  const [seer] = pagesOf('预言家') as [Page];
  const [villager] = pagesOf('平民') as [Page];
  const victim = seatOf(villager);

  await expect(screen.getByRole('heading', { name: '狼人', exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(villager.getByRole('heading', { name: '天黑请闭眼' })).toBeVisible();
  await wolves[0]!.getByLabel('打字商量').fill(`刀 ${victim} 号`);
  await wolves[0]!.getByRole('button', { name: '发送' }).click();
  for (const w of wolves) {
    await expect(w.getByRole('paragraph').filter({ hasText: `刀 ${victim} 号` })).toBeVisible();
    await w.getByRole('button', { name: new RegExp(`^${victim} 号(，|$)`) }).click();
  }
  await expect(wolves[1]!.getByRole('button', { name: `${victim} 号，刀`, exact: true })).toBeVisible();
  // The pack can still change its mind, so everyone else goes on blinking.
  await expect(wolves[1]!.locator('[data-open]')).toHaveCount(11);
  await expect(villager.locator('[data-open]')).toHaveCount(0);
  await expect(villager.getByRole('form', { name: '狼队频道' })).toHaveCount(0);
  await Promise.all([shot(wolves[1]!, 'wolf'), shot(villager, 'waiting'), shot(screen, 'screen-night')]);
  // A phone that is not acting has its seats in exactly the same places. Only the pack has a line to type in, below them.
  const layout = (p: Page) => p.locator('main > *').evaluateAll((all) => all.map((e) => [e.tagName, Math.round(e.getBoundingClientRect().top), Math.round(e.getBoundingClientRect().height)]));
  expect(await layout(villager)).toEqual((await layout(wolves[1]!)).slice(0, -1));
  // Once all four have confirmed, each of them is told whom they kill, and nobody else is.
  const sure = (w: Page) => w.getByRole('button', { name: '确定', exact: true }).click();
  for (const w of wolves.slice(0, 3)) await sure(w);
  await expect(wolves[1]!.getByText(`等 ${seatOf(wolves[3]!)} 号确定`)).toBeVisible();
  await expect(wolves[1]!.getByRole('button', { name: '已确定' })).toBeVisible();
  await shot(wolves[1]!, 'wolf-waits');
  await sure(wolves[3]!);
  for (const w of wolves) await expect(w.getByRole('heading', { name: `今晚刀 ${victim} 号` })).toBeVisible();
  await expect(villager.getByRole('button', { name: '请等待' })).toBeDisabled();
  for (const p of [villager, screen]) await expect(p.getByText('今晚刀')).toHaveCount(0);
  await shot(wolves[1]!, 'wolf-result');

  // A phone that drops in the middle of the night comes back to its turn.
  await wolves[2]!.reload();
  await expect(wolves[2]!.getByRole('button', { name: `${victim} 号，刀`, exact: true })).toBeVisible();

  // What the pack wrote stays on its phones until dawn, and only there.
  await expect(wolves[1]!.getByRole('heading', { name: '狼人请闭眼' })).toBeVisible({ timeout: 40_000 });
  await expect(wolves[1]!.getByText(`今晚刀 ${victim} 号`)).toBeVisible();
  await expect(wolves[1]!.getByRole('paragraph').filter({ hasText: `刀 ${victim} 号` })).toBeVisible();
  await expect(witch.getByRole('heading', { name: `今晚 ${victim} 号倒下了` })).toBeVisible({ timeout: 40_000 });
  await witch.getByRole('button', { name: '解药', exact: true }).click();
  await shot(witch, 'witch');
  await expect(witch.getByText(`救 ${victim} 号`)).toBeVisible();

  await expect(seer.getByRole('heading', { name: '今晚查谁？' })).toBeVisible({ timeout: 40_000 });
  // Who has nothing to confirm sees the same button, in the row of the last seats and on screen on a small phone too.
  for (const [p, name] of [[seer, '确定'], [villager, '请等待']] as const) {
    const size = p.viewportSize()!;
    await p.setViewportSize({ width: 375, height: 553 });
    await p.evaluate(() => window.scrollTo(0, 0));
    const button = p.getByRole('button', { name, exact: true });
    await expect(button).toBeInViewport({ ratio: 1 });
    const [at, last] = [(await button.boundingBox())!, (await p.getByRole('button', { name: /^12 号/ }).boundingBox())!];
    expect(Math.abs(at.y + at.height / 2 - last.y - last.height / 2)).toBeLessThan(8);
    await p.setViewportSize(size);
  }
  const suspect = seatOf(wolves[0]!);
  await seer.getByRole('button', { name: `${suspect} 号`, exact: true }).click();
  await seer.getByRole('button', { name: '确定' }).click();
  await expect(seer.getByRole('heading', { name: `${suspect} 号是狼人` })).toBeVisible();
  await shot(seer, 'seer');

  await expect(screen.getByRole('heading', { name: '天亮了，竞选警长' })).toBeVisible({ timeout: 40_000 });
  await expect(villager.getByRole('heading', { name: '天亮了，竞选警长' })).toBeVisible();
  await expect(wolves[1]!.getByRole('paragraph').filter({ hasText: `刀 ${victim} 号` })).toHaveCount(0);
  await shot(host, 'dawn');
  await host.getByRole('button', { name: '结束这局，回到入座' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '结束这局' }).click();
  await expect(host.getByText('12 / 12')).toBeVisible();
  expect(errors).toEqual([]);
});
