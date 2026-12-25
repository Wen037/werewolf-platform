import { expect, type Browser, type Page } from '@playwright/test';

export async function device(browser: Browser, screen = false): Promise<Page> {
  const context = await browser.newContext(
    screen ? { viewport: { width: 1440, height: 900 }, isMobile: false, locale: 'zh-CN' } : {},
  );
  return context.newPage();
}

/** The home page has no link to the big screen of a room, so this joins as one directly. */
export async function bigScreen(browser: Browser, room: { code: string; password: string }): Promise<Page> {
  const page = await device(browser, true);
  await page.goto('/');
  await page.evaluate(async ({ code, password }) => {
    const res = await fetch(`/api/rooms/${code}/join`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password, screen: true }) });
    localStorage.setItem('ticket:screen', JSON.stringify(await res.json()));
  }, room);
  await page.goto(`/screen/${room.code}`);
  return page;
}

export async function openRoom(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: '创建房间' }).click();
  await page.getByLabel('你的名字').fill('房主');
  await page.getByRole('button', { name: '开房' }).click();
  const sub = await page.getByText(/^密码 \d{3}/).textContent();
  const code = page.url().match(/\/r\/(\d{4})/)![1]!;
  return { code, password: sub!.match(/\d{3}/)![0] };
}

export async function scan(page: Page, room: { code: string; password: string }, name: string) {
  await page.goto(`/r/${room.code}#${room.password}`);
  await page.getByLabel('你的名字').fill(name);
  await page.getByRole('button', { name: '加入房间' }).click();
  await expect(page.getByRole('heading', { name: '找到你的座位' })).toBeVisible();
}

/** Taps "下一步". It asks before it ends a talk. */
export async function tapNext(page: Page, options?: { timeout: number }) {
  await page.getByRole('button', { name: '下一步', exact: true }).click(options);
  const ask = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: '是否进入下一阶段？' }) });
  if (await ask.isVisible()) await ask.getByRole('button', { name: '确定' }).click(options);
}

/**
 * Taps "下一步" and waits until the page shows the stage that follows. A fixed wait is not enough on a slow machine:
 * the next look would still see the old stage, and tapping again would skip the one the test wants.
 * Call before the page opens its room.
 */
export async function stepper(page: Page): Promise<() => Promise<void>> {
  await page.addInitScript(() => {
    const Real = window.WebSocket;
    window.WebSocket = class extends Real {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        this.addEventListener('message', (e) => {
          const text = String(e.data);
          const stage = text.startsWith('{') && JSON.parse(text).room?.game?.at;
          if (stage) document.documentElement.dataset.stage = stage;
        });
      }
    };
  });
  const stage = () => page.evaluate(() => document.documentElement.dataset.stage);
  return async () => {
    const before = await stage();
    const next = page.getByRole('button', { name: '下一步' });
    // The pause before daybreak cannot be skipped, it ends by itself.
    if (await next.isEnabled()) await tapNext(page);
    await expect.poll(stage, { intervals: [20], timeout: 13_000 }).not.toBe(before);
    await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => requestAnimationFrame(done)); }));
  };
}
