import { expect, test } from '@playwright/test';
import type { Ticket } from '../../shared/protocol.ts';
import { headers, cable, RawPhone, rawTable, takeOver } from './raw.ts';

test.describe.configure({ mode: 'parallel' });

test('a tap lost with the network is sent again, but not after the step is over', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const table = await rawTable(request);
  const [mine, other] = table.phones.slice(1).filter((p) => p.role() === 'wolf') as [typeof table.host, typeof table.host];
  const me = mine.room.me.seat!;
  const [first, second] = table.phones.filter((p) => p.role() !== 'wolf').map((p) => p.room.me.seat!);
  const page = await takeOver(browser, mine);
  const net = await cable(page);
  await page.goto(`/r/${table.code}`);
  table.nightfall();
  await expect(page.getByRole('form', { name: '狼队频道' })).toBeVisible({ timeout: 15_000 });
  const vote = () => other.room.game?.me?.turn?.votes?.[me];

  net.cut = true;
  await page.getByRole('button', { name: new RegExp(`^${first} 号(，|$)`) }).click();
  await page.waitForTimeout(1_000);
  expect(vote()).toBeUndefined();
  net.cut = false;
  await expect.poll(vote, { timeout: 8_000 }).toBe(first);
  await expect(page.getByRole('button', { name: `${first} 号，刀`, exact: true })).toBeVisible();

  net.cut = true;
  await page.getByRole('button', { name: new RegExp(`^${second} 号(，|$)`) }).click();
  await expect(page.getByText('连上后会补发刚才的操作')).toBeVisible({ timeout: 8_000 });
  expect(vote()).toBe(first);
  const { stage } = other.room.game!;
  await expect.poll(() => JSON.stringify(other.room.game!.stage) !== JSON.stringify(stage), { timeout: 30_000 }).toBe(true);
  net.cut = false;
  await expect(page.getByText('这次没有算上')).toBeVisible({ timeout: 20_000 });
  // The witch sees who was really attacked: nobody's vote was changed afterwards.
  const witch = table.phones.find((p) => p.role() === 'witch')!;
  await expect.poll(() => witch.room.game?.me?.turn?.knives, { timeout: 15_000 }).toEqual([first]);
});

test('a phone that slept reconnects as soon as it wakes', async ({ browser, request }) => {
  const table = await rawTable(request);
  const page = await takeOver(browser, table.phones[4]!);
  const net = await cable(page);
  await page.goto(`/r/${table.code}`);
  await expect(page.getByRole('button', { name: '记住了' })).toBeEnabled();
  const look = (hidden: boolean, later: number) => page.evaluate(([h, ms]) => {
    const now = Date.now();
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    Date.now = () => now + (ms as number);
    document.dispatchEvent(new Event('visibilitychange'));
  }, [hidden, later] as const);
  net.cut = true;
  await look(true, 0);
  net.cut = false;
  const before = net.opened;
  await look(false, 600_000);
  await expect.poll(() => net.opened, { timeout: 1_000 }).toBe(before + 1);
  await page.getByRole('button', { name: '记住了' }).click();
  await expect(page.getByRole('button', { name: '等其他人' })).toBeVisible({ timeout: 2_000 });
});

test('the night waits for the voice, and any phone can become it', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const table = await rawTable(request);
  const page = await takeOver(browser, table.phones[4]!);
  const screen = await takeOver(browser, table.screen, 'screen');
  await page.goto(`/r/${table.code}`);
  await screen.goto(`/screen/${table.code}`);
  await expect(page.getByRole('button', { name: '记住了' })).toBeEnabled();
  table.nightfall();
  await expect(page.getByRole('heading', { name: '法官的声音断了' })).toBeVisible({ timeout: 15_000 });
  await expect(screen.getByRole('heading', { name: '法官的声音断了' })).toBeVisible();
  await expect(screen.getByRole('button', { name: '点一下，恢复声音' })).toBeVisible();
  await screen.waitForTimeout(7_000);
  expect(table.host.room.game!.endsAt).toBeNull();

  await page.getByRole('button', { name: '用这台手机放声音' }).click();
  await expect.poll(() => table.host.room.game!.stage, { timeout: 10_000 }).toMatchObject({ part: 'act' });
  await expect(screen.getByRole('button', { name: '点一下，恢复声音' })).toHaveCount(0);

  // Reopening the page turns sound off, so it asks for the tap that brings it back.
  await page.reload();
  await page.getByRole('button', { name: '点一下，恢复声音' }).click();
  await expect.poll(() => table.host.room.voice).toBe(true);
});

test('a new phone gets its seat back once the host agrees', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const table = await rawTable(request);
  const host = await takeOver(browser, table.host);
  await host.goto(`/r/${table.code}`);
  const old = table.phones[4]!;
  const role = old.role();

  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto(`/r/${table.code}#${table.password}`);
  await fresh.getByLabel('你的名字').fill('换手机');
  await fresh.getByRole('button', { name: '加入房间' }).click();
  await expect(fresh.getByText('你在观战，只看得到公开信息。')).toBeVisible();
  await fresh.getByRole('button', { name: '换手机了？拿回原来的座位' }).click();
  await fresh.getByRole('button', { name: /^5 号/ }).click();
  await fresh.getByRole('button', { name: '申请拿回 5 号' }).click();
  await expect(fresh.getByRole('heading', { name: '已申请拿回 5 号' })).toBeVisible();

  await expect(host.getByRole('heading', { name: '5 号（玩家5）换手机了？' })).toBeVisible();
  await expect(host.getByRole('dialog').getByText('名字可以随便写')).toBeVisible();
  await host.getByRole('button', { name: '是本人，同意' }).click();
  await expect(host.getByRole('dialog').getByText('旧手机还连着')).toBeVisible();
  old.drop();
  await expect.poll(() => table.phones[1]!.room.seats[4]!.online).toBe(false);
  await host.getByRole('button', { name: '是本人，同意' }).click();
  await expect(host.getByRole('dialog')).toHaveCount(0);
  await expect(fresh.getByRole('button', { name: /按住看身份/ })).toBeVisible();

  await old.connect();
  await expect.poll(() => old.errors).toContain('signedOut');
  await fresh.reload();
  await expect(fresh.getByText(/^5 号/).first()).toBeVisible();
  expect(role).toBeTruthy();
});

test('a phone that went silent shows as offline', async ({ request }) => {
  test.setTimeout(90_000);
  const table = await rawTable(request);
  const silent = table.phones[6]!;
  silent.drop();
  await silent.connect({ pings: false });
  await expect.poll(() => table.host.room.seats[6]!.online).toBe(true);
  await expect.poll(() => table.host.room.seats[6]!.online, { timeout: 70_000 }).toBe(false);
  expect(table.host.room.seats.filter((s) => !s.online)).toHaveLength(1);
});

test('silent connections cannot keep a phone out of its room', async ({ request, baseURL }) => {
  const ticket: Ticket = await (await request.post('/api/rooms', { headers, data: { board: 'classic', name: '房主', avatar: 'a' } })).json();
  const silent = await Promise.all(Array.from({ length: 100 }, () => new Promise<WebSocket>((done) => {
    const ws = new WebSocket(`${baseURL!.replace(/^http/, 'ws')}/api/rooms/${ticket.code}/ws`, { headers: { Origin: baseURL! } } as unknown as string[]);
    ws.onopen = ws.onerror = () => done(ws);
  })));
  const host = await new RawPhone(ticket).connect();
  expect(host.room.me.kind).toBe('host');
  host.drop();
  silent.forEach((ws) => ws.close());
});

test('someone who comes after the start watches, and cannot act as the voice', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const table = await rawTable(request);
  const page = await (await browser.newContext()).newPage();
  await page.goto(`/r/${table.code}#${table.password}`);
  await page.getByLabel('你的名字').fill('路人');
  await page.getByRole('button', { name: '加入房间' }).click();
  const note = page.getByText('你在观战，只看得到公开信息。');
  await expect(note).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/watch-cards.png` });
  table.nightfall();
  await expect(page.getByText('第 1 夜')).toBeVisible();
  await expect(page.getByRole('timer')).toBeVisible({ timeout: 15_000 });
  await expect(note).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/watch-night.png` });

  const ticket: Ticket = await (await request.post(`/api/rooms/${table.code}/join`, { headers, data: { password: table.password, name: '路人', avatar: 'a' } })).json();
  const watcher = await new RawPhone(ticket, true).connect();
  table.screen.drop();
  await expect.poll(() => table.host.room.voice).toBe(false);
  await expect.poll(() => watcher.room.voice).toBe(false);
  expect(watcher.errors).toEqual([]);
  await page.getByRole('button', { name: '离开' }).click();
  await expect(page).toHaveURL('/');
});

test('one person with many pages cannot keep the others out', async ({ request }) => {
  test.setTimeout(90_000);
  const table = await rawTable(request);
  const { ticket } = table.phones[3]!;
  const many = [];
  for (let i = 0; i < 100; i++) many.push(await new RawPhone(ticket).connect());
  const back = table.phones[5]!;
  back.drop();
  await back.connect();
  await expect.poll(() => table.host.room.seats.every((s) => s.online)).toBe(true);
  many.forEach((p) => p.drop());
});

test('a connection that sends too much is closed, and the room goes on', async ({ request }) => {
  const table = await rawTable(request);
  const loud = new WebSocket(`ws://localhost:5174/api/rooms/${table.code}/ws`, { headers: { Origin: 'http://localhost:5174' } } as never);
  const closed = new Promise<number>((done) => { loud.onclose = (e) => done(e.code); });
  await new Promise((done) => { loud.onopen = done; });
  for (let i = 0; i < 61; i++) loud.send('{}');
  expect(await closed).toBe(1008);
  await expect.poll(() => table.host.room.seats.every((s) => s.online)).toBe(true);
});

test('a host who stood up watches, and still leads the game', async ({ browser, request }) => {
  test.setTimeout(90_000);
  const table = await rawTable(request);
  table.host.send({ type: 'endGame' });
  await expect.poll(() => table.host.room.game).toBeNull();
  table.host.send({ type: 'stand' });
  const ticket: Ticket = await (await request.post(`/api/rooms/${table.code}/join`, { headers, data: { password: table.password, name: '替补', avatar: 'a' } })).json();
  const spare = await new RawPhone(ticket).connect();
  spare.send({ type: 'sit', seat: 1 });
  await expect.poll(() => table.host.room.seats.every((s) => s.name)).toBe(true);
  table.host.send({ type: 'start' });
  await expect.poll(() => table.host.room.game?.stage.kind).toBe('cards');

  const host = await takeOver(browser, table.host);
  await host.goto(`/r/${table.code}`);
  await expect(host.getByText('你在观战，只看得到公开信息。')).toBeVisible();
  if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/watch-host.png` });
  await expect(host.getByRole('button', { name: '离开' })).toHaveCount(0);
  await host.getByRole('button', { name: '不等了，直接天黑' }).click();
  await host.getByRole('button', { name: '直接天黑', exact: true }).click();
  await expect(host.getByText('第 1 夜')).toBeVisible();
  await expect(host.getByRole('button', { name: '结束这局' })).toHaveCount(0);
});

test('a phone that nobody touches finds out by itself that the network is gone', async ({ browser, request }) => {
  test.setTimeout(60_000);
  const table = await rawTable(request);
  const page = await takeOver(browser, table.phones[4]!);
  const net = await cable(page);
  await page.goto(`/r/${table.code}`);
  await expect(page.getByRole('button', { name: '记住了' })).toBeEnabled();
  net.cut = true;
  // Nobody touches the phone, and it still notices by itself.
  await expect(page.getByText('网断了')).toBeVisible({ timeout: 11_000 });
  net.cut = false;
  await expect(page.getByText('网断了')).toHaveCount(0, { timeout: 7_000 });
});

test('a tap finds a dead connection at once', async ({ browser, request }) => {
  const table = await rawTable(request);
  const page = await takeOver(browser, table.phones[4]!);
  const net = await cable(page);
  await page.goto(`/r/${table.code}`);
  const ready = page.getByRole('button', { name: '记住了' });
  await expect(ready).toBeEnabled();
  net.cut = true;
  await ready.click();
  await page.waitForTimeout(500);
  net.cut = false;
  await expect.poll(() => table.host.room.game!.ready, { timeout: 6_000 }).toBe(1);
});
