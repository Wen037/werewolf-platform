import { expect, type Browser, type Page } from '@playwright/test';

export async function device(browser: Browser, screen = false): Promise<Page> {
  const context = await browser.newContext(
    screen ? { viewport: { width: 1440, height: 900 }, isMobile: false, locale: 'zh-CN' } : {},
  );
  return context.newPage();
}

export async function openRoom(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: '创建房间，请法官' }).click();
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
