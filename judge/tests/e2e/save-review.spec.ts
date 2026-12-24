import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import type { Review } from '../../shared/review.ts';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const review: Review = {
  board: 'classic', code: '4821', winner: 'good', lastDay: 1, endedAt: Date.UTC(2026, 11, 24, 4),
  players: Array.from({ length: 12 }, (_, i) => ({
    seat: i + 1, name: i ? `玩家${i + 1}` : '<b>房主</b>', avatar: i === 1 ? 'art:witch' : `face-${i}`,
    roles: [i < 4 ? 'wolf' : i === 4 ? 'seer' : 'villager'], won: i >= 4, mvp: i === 4, score: i >= 4 ? 2 : -1, items: [{ key: i >= 4 ? 'win' : 'lose', points: i >= 4 ? 2 : -1 }],
  })),
  events: [
    { type: 'packKnife', public: false, night: 1, votes: { 1: 6, 2: 6 }, target: 6 },
    { type: 'check', public: false, night: 1, by: 5, target: 1, result: 'wolf' },
    { type: 'nightDeaths', public: true, day: 1, seats: [6] },
  ],
};

async function save(page: Page, button: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
  return { name: file.suggestedFilename(), path: await file.path() };
}

test.beforeEach(async ({ page }) => {
  await page.route(`**/api/games/${ID}`, (r) => r.fulfill({ json: review }));
});

test('a review can be saved as text', async ({ page }) => {
  await page.goto(`/g/${ID}`);
  const { name, path } = await save(page, 'txt 版');
  expect(name).toMatch(/^复盘 .+\.txt$/);
  const text = await readFile(path, 'utf8');
  expect(text).toContain('5 号 玩家5：预言家');
  expect(text).toContain('昨晚 6 号玩家出局。');
  await expect(page.getByText('已导出，在「下载」里')).toBeVisible();
});

test('a review can be saved as a web page that opens without a network', async ({ page, context }) => {
  await page.goto(`/g/${ID}`);
  const { name, path } = await save(page, '网页版');
  expect(name).toMatch(/^复盘 .+\.html$/);
  const html = await readFile(path, 'utf8');
  await context.setOffline(true);
  const copy = await context.newPage();
  await copy.setContent(html);
  await expect(copy.getByRole('heading', { level: 1 })).toHaveText('好人胜利');
  await expect(copy.getByText('1 号 <b>房主</b>')).toBeVisible();
  await expect(copy.getByText('昨晚 6 号玩家出局。')).toBeVisible();
  const pictures = copy.locator('img');
  await expect(pictures).toHaveCount(24);
  expect(await pictures.evaluateAll((all) => all.every((x) => (x as HTMLImageElement).naturalWidth > 0))).toBe(true);
  expect(html).toContain('data:image/webp');
  expect(await copy.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test.describe('in WeChat', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 MicroMessenger/8.0.50' });
  test('says to open the page in a browser', async ({ page }) => {
    await page.goto(`/g/${ID}`);
    await expect(page.getByText('微信里不能保存文件')).toBeVisible();
    await expect(page.getByRole('button', { name: 'txt 版' })).toHaveCount(0);
  });
});
