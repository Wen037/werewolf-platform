import { expect, test } from '@playwright/test';
import { bigScreen, device, openRoom, scan } from './helpers.ts';
import { headers } from './raw.ts';

test('12 phones and a big screen fill one table', async ({ page: host, browser }) => {
  test.setTimeout(90_000);
  const room = await openRoom(host);

  const screen = await bigScreen(browser, room);
  await expect(screen.getByText('已就座 0 / 12')).toBeVisible();

  await host.getByRole('button', { name: '1 号，空位', exact: true }).click();
  await expect(host.getByRole('button', { name: '1 号，你', exact: true })).toBeVisible();

  const guests = await Promise.all(Array.from({ length: 11 }, () => device(browser)));
  await Promise.all(
    guests.map(async (page, i) => {
      await scan(page, room, `玩家${i + 2}`);
      await page.getByRole('button', { name: `${i + 2} 号，空位`, exact: true }).click();
    }),
  );
  await expect(screen.getByRole('heading', { name: '人齐了' })).toBeVisible();
  await expect(guests[0]!.getByText('12 / 12')).toBeVisible();

  // A dropped phone shows as offline, then comes back to the same seat.
  await guests[3]!.goto('about:blank');
  await expect(host.getByRole('button', { name: '5 号，玩家5 离线', exact: true })).toBeVisible();
  await guests[3]!.goto(`/r/${room.code}`);
  await expect(guests[3]!.getByRole('button', { name: '5 号，你', exact: true })).toBeVisible();

  // The host clears a seat, then closes the room.
  await host.getByRole('button', { name: '7 号，玩家7', exact: true }).click();
  await host.getByRole('button', { name: '踢到观战' }).click();
  await expect(screen.getByRole('heading', { name: '还差 7 号' })).toBeVisible();
  await host.getByRole('button', { name: '解散房间' }).click();
  await host.getByRole('dialog').getByRole('button', { name: '解散房间' }).click();
  await expect(guests[0]!.getByRole('heading', { name: '房间已解散' })).toBeVisible();
  await expect(screen.getByRole('heading', { name: '房间已解散' })).toBeVisible();
});

test('a player moved to the spectators can sit again after 20 seconds', async ({ page: host, browser }) => {
  test.setTimeout(60_000);
  const room = await openRoom(host);
  const a = await device(browser);
  await scan(a, room, '甲');
  await host.getByRole('button', { name: '1 号，空位', exact: true }).click();
  await a.getByRole('button', { name: '2 号，空位', exact: true }).click();
  await host.getByRole('button', { name: '2 号，甲', exact: true }).click();
  await expect(host.getByRole('dialog')).toContainText('20 秒后');
  await host.getByRole('button', { name: '踢到观战' }).click();

  const moved = a.getByRole('heading', { name: '房主把你移到了观战' });
  await expect(moved).toBeVisible();
  await a.reload();
  await expect(moved).toBeVisible();
  await expect(a.getByText(/^\d+ 秒后可以重新选座位/)).toBeVisible();
  const seat = a.getByRole('button', { name: '2 号，空位', exact: true });
  await seat.click();
  await expect(host.getByRole('button', { name: '2 号，空位', exact: true })).toBeVisible();
  await expect(a.getByRole('heading', { name: '你在观战' })).toBeVisible({ timeout: 25_000 });
  await seat.click();
  await expect(host.getByRole('button', { name: '2 号，甲', exact: true })).toBeVisible();
});

test('two people tapping one seat: only one gets it', async ({ page: host, browser }) => {
  const room = await openRoom(host);
  const [a, b] = await Promise.all([device(browser), device(browser)]);
  await Promise.all([scan(a!, room, '甲'), scan(b!, room, '乙')]);
  await Promise.all([a!, b!].map((p) => p.getByRole('button', { name: /^3 号/ }).click()));
  await expect(host.getByRole('button', { name: /^3 号，(甲|乙)$/ })).toBeVisible();
  await expect(host.getByText('1 / 12')).toBeVisible();
});

test('wrong passwords are refused, then blocked', async ({ page: host, request }) => {
  const room = await openRoom(host);
  const wrong = room.password === '000' ? '001' : '000';
  const join = (password: string) => request.post(`/api/rooms/${room.code}/join`, { headers, data: { password, name: '甲' } });
  // The first five are free, and the sixth starts a wait that holds even for the right password.
  for (let i = 0; i < 6; i++) expect((await join(wrong)).status()).toBe(403);
  expect((await join(room.password)).status()).toBe(429);
});

test('a player leaves and the language switches', async ({ page: host, browser }) => {
  const room = await openRoom(host);
  const a = await device(browser);
  // On a slow network the server hears of a closed connection before what was sent just before, and then ignores that.
  await a.routeWebSocket(/\/ws$/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((m) => { setTimeout(() => server.send(m), 200); });
  });
  await scan(a, room, '甲');
  await a.getByRole('button', { name: '2 号，空位', exact: true }).click();
  await expect(host.getByRole('button', { name: '2 号，甲', exact: true })).toBeVisible();
  // Standing up is watching, until they sit down again.
  await a.getByRole('button', { name: '站起来' }).click();
  await expect(a.getByRole('heading', { name: '你在观战' })).toBeVisible();
  await a.reload();
  await expect(a.getByRole('heading', { name: '你在观战' })).toBeVisible();
  await a.getByRole('button', { name: '2 号，空位', exact: true }).click();
  await expect(host.getByRole('button', { name: '2 号，甲', exact: true })).toBeVisible();
  await a.getByRole('button', { name: '离开' }).click();
  await a.getByRole('dialog').getByRole('button', { name: '离开' }).click();
  await expect(host.getByRole('button', { name: '2 号，空位', exact: true })).toBeVisible();
  await expect(a.getByRole('link', { name: /回到房间/ })).toHaveCount(0);
  await a.getByRole('button', { name: 'Switch to English' }).click();
  await expect(a.getByRole('heading', { name: /Night falls/ })).toBeVisible();
});

test('quick taps on the seconds all count', async ({ page: host }) => {
  await openRoom(host);
  await host.getByRole('button', { name: '房间设置' }).click();
  const wolves = host.getByRole('textbox', { name: '狼人（第一夜）' });
  // All in one go, before the server can answer the first tap.
  await host.getByRole('button', { name: '狼人（第一夜）减少' }).evaluate(async (b: HTMLElement) => {
    for (let i = 0; i < 6; i++) {
      b.click();
      await Promise.resolve();
    }
  });
  await expect(wolves).toHaveValue('10');
  await host.reload();
  await host.getByRole('button', { name: '房间设置' }).click();
  await expect(wolves).toHaveValue('10');
});

test('the share icon opens the share menu, or copies the link', async ({ page: host, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  // Neither Chromium on Linux nor WeChat has a share menu.
  await host.addInitScript(() => Reflect.deleteProperty(Navigator.prototype, 'share'));
  const room = await openRoom(host);
  const icon = host.getByRole('button', { name: '分享房间链接' });
  await icon.click();
  await expect(host.getByText('链接已复制，去微信粘贴')).toBeVisible();
  expect(await host.evaluate(() => navigator.clipboard.readText())).toContain(`/r/${room.code}#${room.password}`);

  const shared = await host.evaluateHandle(() => {
    const calls: ShareData[] = [];
    Object.assign(navigator, { share: async (d: ShareData) => void calls.push(d) });
    return calls;
  });
  await icon.click();
  expect((await shared.jsonValue())[0]?.url).toContain(`/r/${room.code}#${room.password}`);
});

test('the seconds can be typed, and stay between 5 and 90', async ({ page: host }) => {
  await openRoom(host);
  await host.getByRole('button', { name: '房间设置' }).click();
  const witch = host.getByRole('textbox', { name: '女巫' });
  await expect(witch).toHaveValue('15');
  for (const [typed, kept] of [['37', '37'], ['3', '5'], ['99', '90'], ['', '90']] as const) {
    await witch.fill(typed);
    await witch.press('Enter');
    await expect(witch).toHaveValue(kept);
  }
  await expect(host.getByRole('button', { name: '女巫增加' })).toBeDisabled();
  await expect(host.getByText('已保存')).toBeVisible();
  await host.reload();
  await host.getByRole('button', { name: '房间设置' }).click();
  await expect(witch).toHaveValue('90');
});

test('another site cannot open or join a room', async ({ request }) => {
  const { code, password } = await (await request.post('/api/rooms', { headers, data: { board: 'classic', name: '甲', avatar: 'a1' } })).json();
  for (const Origin of ['https://evil.example', 'null']) {
    expect((await request.post('/api/rooms', { headers: { Origin }, data: { board: 'classic', name: '甲', avatar: 'a1' } })).status()).toBe(403);
    expect((await request.post(`/api/rooms/${code}/join`, { headers: { Origin }, data: { password, name: '乙', avatar: 'a1' } })).status()).toBe(403);
  }
});
