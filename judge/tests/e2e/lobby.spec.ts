import { expect, test, type Browser, type Page } from '@playwright/test';

async function device(browser: Browser, screen = false): Promise<Page> {
  const context = await browser.newContext(
    screen ? { viewport: { width: 1440, height: 900 }, isMobile: false, locale: 'zh-CN' } : {},
  );
  return context.newPage();
}

async function openRoom(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: '创建房间，请法官' }).click();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开房' }).click();
  const sub = await page.getByText(/^密码 \d{3}/).textContent();
  const code = page.url().match(/\/r\/(\d{4})/)![1]!;
  return { code, password: sub!.match(/\d{3}/)![0] };
}

async function scan(page: Page, room: { code: string; password: string }, name: string) {
  await page.goto(`/r/${room.code}#${room.password}`);
  await page.getByLabel('你的名字').fill(name);
  await page.getByRole('button', { name: '加入房间' }).click();
  await expect(page.getByRole('heading', { name: '找到你的座位' })).toBeVisible();
}

test('12 phones and a big screen fill one table', async ({ page: host, browser }) => {
  test.setTimeout(90_000);
  const room = await openRoom(host);

  const screen = await device(browser, true);
  await screen.goto('/');
  await screen.getByLabel('房间号').fill(room.code);
  await screen.getByLabel('密码').fill(room.password);
  await screen.getByRole('button', { name: /开大屏/ }).click();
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
  await host.getByRole('button', { name: '确定' }).click();
  await expect(screen.getByRole('heading', { name: '还差 7 号' })).toBeVisible();
  await host.getByRole('button', { name: '解散房间' }).click();
  await host.getByRole('button', { name: '确定' }).click();
  await expect(guests[0]!.getByRole('heading', { name: '这个房间已经关闭' })).toBeVisible();
  await expect(screen.getByRole('heading', { name: '这个房间已经关闭' })).toBeVisible();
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
  const join = (password: string) => request.post(`/api/rooms/${room.code}/join`, { data: { password, name: '甲' } });
  for (let i = 0; i < 10; i++) expect((await join(wrong)).status()).toBe(403);
  expect((await join(room.password)).status()).toBe(429);
});

test('a player leaves and the language switches', async ({ page: host, browser }) => {
  const room = await openRoom(host);
  const a = await device(browser);
  await scan(a, room, '甲');
  await a.getByRole('button', { name: '2 号，空位', exact: true }).click();
  await expect(host.getByRole('button', { name: '2 号，甲', exact: true })).toBeVisible();
  await a.getByRole('button', { name: '离开' }).click();
  await expect(host.getByRole('button', { name: '2 号，空位', exact: true })).toBeVisible();
  await expect(a.getByRole('link', { name: /回到房间/ })).toHaveCount(0);
  await a.getByRole('button', { name: 'Switch to English' }).click();
  await expect(a.getByRole('heading', { name: /Night falls/ })).toBeVisible();
});
