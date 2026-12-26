import { expect, test, type Page } from '@playwright/test';
import { device, openRoom, scan, stepper, tapNext } from './helpers.ts';

/** Every tap must show at once what happened to it. These tests hold back the network to see the moments in between. */
async function slowNet(page: Page) {
  const net = { delay: 0 };
  await page.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => {
      if (net.delay) setTimeout(() => server.send(m), net.delay);
      else server.send(m);
    });
    server.onMessage((m) => ws.send(m));
  });
  return net;
}

/** Opens a test room and plays to the given role's step, on that role's phone. */
async function toStep(page: Page, role: string, title: RegExp, board?: RegExp) {
  const step = await stepper(page);
  await page.goto('/test');
  if (board) await page.getByRole('radio', { name: board }).first().check();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await seats.getByRole('button', { name: new RegExp(role) }).first().click();
  const main = page.getByRole('main');
  const heading = main.getByRole('heading', { name: title });
  for (let i = 0; i < 20 && !(await heading.count()); i++) await step();
  await expect(heading).toBeVisible();
  const targets = (await seats.getByRole('button', { name: /平民/ }).allTextContents()).map((x) => x.match(/^\d+/)![0]);
  const button = (name: string | RegExp) => main.getByRole('button', { name });
  return { main, button, target: targets[0]!, seat: (n: string) => button(new RegExp(`^${n} 号(，|$)`)), status: main.getByRole('status') };
}

test('a pressed button changes before it is let go', async ({ page }) => {
  await openRoom(page);
  const button = page.getByRole('button', { name: '换板子' });
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await expect.poll(() => button.evaluate((e) => getComputedStyle(e).filter)).toContain('brightness');
  await page.mouse.up();
});

test('on a slow network the choice stays and the button says it is sending', async ({ page }) => {
  const net = await slowNet(page);
  const { button, seat, target } = await toStep(page, '预言家', /今晚查谁/);
  await expect(button('确定')).toBeDisabled();
  await expect(button('取消')).toHaveCount(0);
  // Everyone but the Seer can be checked, and blinks until someone is picked.
  const rings = page.locator('[data-open]');
  await expect(rings).toHaveCount(11);
  // Only on the phone of who acts.
  const phones = page.getByRole('group', { name: '切换到谁的手机' });
  await phones.getByRole('button', { name: /平民/ }).first().click();
  await expect(rings).toHaveCount(0);
  await phones.getByRole('button', { name: /预言家/ }).click();
  await expect(rings).toHaveCount(11);
  await seat(target).click();
  await expect(rings).toHaveCount(0);
  await expect(button('确定')).toBeEnabled();

  // A second tap takes the choice back.
  await seat(target).click();
  await expect(button('确定')).toBeDisabled();

  await seat(target).click();
  net.delay = 2500;
  await button('确定').click();
  await expect(button('提交中…')).toBeDisabled();
  await expect(seat(target)).toHaveAccessibleName(`${target} 号，已选`);
  await expect(button('已确定')).toBeVisible();
  await expect(page.getByRole('heading', { name: `${target} 号是好人` })).toBeVisible();
});

test('a check that was not confirmed still counts, and its result shows when time is up', async ({ page }) => {
  const { main, seat, target } = await toStep(page, '预言家', /今晚查谁/);
  await seat(target).click();
  await expect(main.getByRole('button', { name: '确定', exact: true })).toBeEnabled();
  await expect(main.getByRole('status')).toHaveText('倒数到 1 时请闭眼！');
  await page.getByRole('button', { name: '下一步' }).click();
  await expect(main.getByText(new RegExp(`${target} 号.*好人`))).toBeVisible();
});

test('a wolf takes a vote back', async ({ page }) => {
  const { main, seat, target } = await toStep(page, '狼人', /今晚刀谁/);
  await seat(target).click();
  await expect(main.getByText(/^你、.* 号 刀/)).toBeVisible();
  await seat(target).click();
  await expect(main.getByText('未选择')).toBeVisible();
  await expect(main.getByText(/^你、/)).toHaveCount(0);
});

test('sitting down shows at once, and a taken seat says why nothing happened', async ({ page: host, browser }) => {
  const room = await openRoom(host);
  await host.getByRole('button', { name: '1 号，空位', exact: true }).click();
  const guest = await device(browser);
  const net = await slowNet(guest);
  await scan(guest, room, '甲');
  await guest.getByRole('button', { name: '1 号，房主', exact: true }).click();
  await expect(guest.getByText('1 号有人了，请选空位')).toBeVisible();
  net.delay = 1500;
  await guest.getByRole('button', { name: '3 号，空位', exact: true }).click();
  await expect(guest.getByRole('button', { name: '3 号，入座中', exact: true })).toBeVisible();
  await expect(guest.getByRole('button', { name: '3 号，你', exact: true })).toBeVisible();
});

test('a smaller role set asks first and names who loses a seat', async ({ page: host }) => {
  await openRoom(host);
  await host.getByRole('button', { name: '12 号，空位', exact: true }).click();
  await expect(host.getByText('1 / 12')).toBeVisible();
  await host.getByRole('button', { name: '换板子' }).click();
  const sheet = host.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: '换成这副' })).toBeDisabled();
  await sheet.getByRole('radio', { name: /双身份金宝宝 9 人/ }).check();
  await expect(sheet.getByText('人数变少，12 号会离开座位')).toBeVisible();
  await sheet.getByRole('button', { name: '换成这副' }).click();
  await expect(host.getByText('0 / 9')).toBeVisible();
  await expect(sheet).toHaveCount(0);

  // Sliding off a button does not close the sheet.
  await host.getByRole('button', { name: '房间设置' }).click();
  await host.getByRole('button', { name: '好了' }).scrollIntoViewIfNeeded();
  const box = (await host.getByRole('button', { name: '好了' }).boundingBox())!;
  await host.mouse.move(box.x + 20, box.y + 20);
  await host.mouse.down();
  await host.mouse.move(2, 2);
  await host.mouse.up();
  await expect(sheet).toBeVisible();
});

test('the confirm button turns green while only that tap is missing', async ({ page }) => {
  const { main, seat, target } = await toStep(page, '预言家', /今晚查谁/);
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  const fill = (name: string) => button(name).evaluate((e) => getComputedStyle(e).backgroundColor);
  const plain = await fill('确定');
  await seat(target).click();
  await expect(button('确定')).toBeEnabled();
  expect(await fill('确定')).toBe('rgb(27, 94, 61)');
  await seat(target).click();
  expect(await fill('确定')).toBe(plain);
  await seat(target).click();
  await button('确定').click();
  await expect(button('已确定')).toBeVisible();
  expect(await fill('已确定')).not.toBe('rgb(27, 94, 61)');
});

test('the shield counts as soon as it is chosen, and another tap lowers it', async ({ page }) => {
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('radio', { name: /侦探/ }).first().check();
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await seats.getByRole('button', { name: /怪盗/ }).click();
  const main = page.getByRole('main');
  const shield = main.getByRole('button', { name: '顶盾', exact: true });
  await expect(async () => {
    if (!(await shield.count())) await tapNext(page);
    await expect(shield).toBeVisible({ timeout: 700 });
  }).toPass({ timeout: 20_000 });
  await shield.click();
  await expect(main.getByRole('button', { name: '确定', exact: true })).toBeEnabled();
  await expect(main.getByRole('status')).toHaveText('倒数到 1 时请闭眼！');
  // The server has it: it is still there after a look at another phone.
  await seats.getByRole('button', { name: /女巫/ }).click();
  await expect(shield).toHaveCount(0);
  await seats.getByRole('button', { name: /怪盗/ }).click();
  await expect(shield).toHaveAttribute('aria-pressed', 'true');
  await shield.click();
  await expect(shield).toHaveAttribute('aria-pressed', 'false');
});

test('the Magician can drop both seats with one tap', async ({ page }) => {
  const { button, seat, target } = await toStep(page, '魔术师', /今晚换哪两个人/, /狼王魔术师/);
  const other = target === '1' ? '2' : '1';
  await expect(button('取消')).toBeDisabled();
  await seat(target).click();
  await seat(other).click();
  // One of the two can be the Magician, whose own seat also says so.
  await expect(seat(target)).toHaveAccessibleName(new RegExp(`^${target} 号，已选(、魔术师)?$`));
  await expect(seat(other)).toHaveAccessibleName(new RegExp(`^${other} 号，已选(、魔术师)?$`));
  await button('取消').click();
  await expect(seat(target)).not.toHaveAccessibleName(/已选/);
  await expect(button('取消')).toBeDisabled();
  // The server has dropped them too.
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await seats.getByRole('button', { name: /女巫|预言家/ }).first().click();
  await expect(button('取消')).toHaveCount(0);
  await seats.getByRole('button', { name: /魔术师/ }).click();
  await expect(button('取消')).toBeDisabled();
});

test('the Dreamer picks who sleepwalks with one tap', async ({ page }) => {
  const { button, seat, target } = await toStep(page, '摄梦人', /今晚让谁梦游/, /狼王摄梦人/);
  await seat(target).click();
  await expect(seat(target)).toHaveAccessibleName(`${target} 号，已选`);
  await expect(page.locator('[data-mark=dream]')).toBeVisible();
  // It can be confirmed, and without that it is still there after a look at another phone.
  await expect(button('确定')).toBeEnabled();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  await seats.getByRole('button', { name: /女巫/ }).click();
  await expect(page.locator('[data-mark=dream]')).toHaveCount(0);
  await seats.getByRole('button', { name: /摄梦人/ }).click();
  await expect(seat(target)).toHaveAccessibleName(`${target} 号，已选`);
});

test('the Hunter’s shot counts when time is up, without confirming', async ({ page }) => {
  test.setTimeout(90_000);
  const step = await stepper(page);
  await page.goto('/test');
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开测试房间' }).click();
  await page.getByRole('button', { name: '开始游戏' }).click();
  const seats = page.getByRole('group', { name: '切换到谁的手机' });
  const main = page.getByRole('main');
  const hunter = (await seats.getByRole('button', { name: /猎人/ }).textContent())!.match(/^\d+/)![0];
  const seat = (n: string) => main.getByRole('button', { name: new RegExp(`^${n} 号(，|$)`) });
  await seats.getByRole('button', { name: /狼人/ }).first().click();
  while (!(await main.getByRole('heading', { name: '今晚刀谁？' }).count())) await step();
  await seat(hunter).click();
  await seats.getByRole('button', { name: /猎人/ }).click();
  const shoot = main.getByText('你要带走');
  while (!(await shoot.count())) await step();
  const target = hunter === '1' ? '2' : '1';
  await seat(target).click();
  await expect(main.getByRole('status').first()).toHaveText('选好了。点「确定」就提前提交');
  // The server has it: it is still there after a look at another phone.
  await seats.getByRole('button', { name: /预言家/ }).click();
  await seats.getByRole('button', { name: /猎人/ }).click();
  await expect(seat(target)).toHaveAccessibleName(new RegExp(`^${target} 号，已选`));
  await step();
  await expect(page.getByRole('log')).toContainText(`${hunter} 号（你）带走了 ${target} 号`);
});
