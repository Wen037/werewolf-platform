import { expect, test, type Page } from '@playwright/test';
import { mayTakeOver } from '../../shared/fill.ts';
import { rawTable, takeOver } from './raw.ts';

const shot = async (page: Page, name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };

test('the host takes the game over, shows the roles, and completes the review', async ({ browser, request }) => {
  test.setTimeout(240_000);
  const table = await rawTable(request);
  const { host, phones } = table;
  const ready = () => { const { stage, record } = host.room.game!; return mayTakeOver(stage, record, false); };
  table.nightfall();
  // The screen is the voice and says each line at once, and the host ends every talk.
  const timer = setInterval(() => {
    const { game } = host.room;
    if (game && game.stage.kind !== 'night' && !ready()) {
      table.screen.send({ type: 'said', at: game.at });
      if (game.next) host.send({ type: 'next' });
    }
  }, 300);
  await expect.poll(ready, { timeout: 200_000 }).toBe(true);
  clearInterval(timer);

  const page = await takeOver(browser, host);
  const guest = await takeOver(browser, phones[4]!);
  const screen = await takeOver(browser, table.screen, 'screen');
  await page.goto(`/r/${table.code}`);
  await guest.goto(`/r/${table.code}`);
  await screen.goto(`/screen/${table.code}`);
  await expect(guest.getByRole('button', { name: '接管' })).toHaveCount(0);
  await page.getByRole('button', { name: '接管', exact: true }).click();
  await shot(page, '1-接管');
  await page.getByRole('button', { name: '手动接管' }).click();
  for (const p of [page, guest, screen]) await expect(p.getByRole('heading', { name: '真人法官主持' })).toBeVisible();
  await shot(page, '2-主持中');
  await shot(guest, '2b-玩家');
  await expect(guest.getByRole('button', { name: /公开身份|退回/ })).toHaveCount(0);

  await page.getByRole('button', { name: '退回网站主持' }).click();
  await page.getByRole('button', { name: '退回', exact: true }).click();
  await page.getByRole('button', { name: '接管', exact: true }).click();
  await page.getByRole('button', { name: '手动接管' }).click();

  await page.getByRole('button', { name: '游戏结束，公开身份' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: '公开身份' })).toBeDisabled();
  await sheet.getByRole('button', { name: '好人' }).click();
  await shot(page, '3-选胜负');
  await sheet.getByRole('button', { name: '公开身份' }).click();
  for (const p of [page, guest, screen]) await expect(p.getByRole('heading', { name: '好人胜利' })).toBeVisible();
  await expect(guest.getByRole('link', { name: '查看复盘' })).toBeVisible();
  await expect(guest.getByRole('link', { name: '补全复盘' })).toHaveCount(0);
  await shot(page, '4-公开身份');

  await page.getByRole('link', { name: '补全复盘' }).click();
  await expect(page.getByRole('button', { name: '放逐', exact: true })).toBeVisible();
  await shot(page, '5-补全-白天');
  await page.getByRole('button', { name: '放逐', exact: true }).click();
  await sheet.getByRole('button', { name: '3 号' }).click();
  await sheet.getByRole('button', { name: '保存' }).click();
  await expect(page.getByText('已保存')).toBeVisible();
  await page.getByRole('button', { name: '放逐投票' }).click();
  const votes = sheet.getByRole('group', { name: '投给谁？' });
  const voters = sheet.getByRole('group', { name: '谁投的？' });
  await votes.getByRole('button', { name: '3 号' }).click();
  for (const n of [1, 2, 5, 6]) await voters.getByRole('button', { name: `${n} 号`, exact: true }).click();
  await shot(page, '6-投票');
  await sheet.getByRole('button', { name: '弃票' }).click();
  await voters.getByRole('button', { name: '7 号' }).click();
  await sheet.getByRole('button', { name: '保存' }).click();
  await page.getByRole('button', { name: '第 2 夜', exact: true }).click();
  await page.getByRole('button', { name: /^狼人刀人/ }).click();
  await shot(page, '7-刀人');
  const seat = (text: RegExp) => sheet.getByRole('button', { name: /^\d+ 号/, disabled: false }).filter({ hasText: text });
  const victim = (await seat(/平民/).first().textContent())!.match(/\d+/)![0];
  await seat(/平民/).first().click();
  await sheet.getByRole('button', { name: '保存' }).click();
  await page.getByRole('button', { name: /预言家 · 查验/ }).click();
  await seat(/狼人/).last().click();
  await sheet.getByRole('button', { name: '狼人', exact: true }).click();
  await shot(page, '8-查验');
  await sheet.getByRole('button', { name: '保存' }).click();
  await expect(page.getByText('已保存')).toBeVisible();
  await shot(page, '9-补全-夜里');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('link', { name: '看复盘' }).first().click();
  await expect(page.getByText('房主接管，以下为补录')).toBeVisible();
  await expect(page.getByText('3号放逐')).toBeVisible();
  await expect(page.getByRole('heading', { name: '得分' })).toHaveCount(0);
  await page.getByRole('button', { name: '第 2 天' }).click();
  await expect(page.getByText('第 2 夜 · 房主补录')).toBeVisible();
  await expect(page.getByText(`刀${victim}`, { exact: true })).toBeVisible();
  await shot(page, '10-复盘');
  const id = page.url().split('/').at(-1)!;

  // What was added is still there, and nobody else can change it.
  await page.getByRole('link', { name: '补全复盘' }).click();
  await expect(page.getByRole('button', { name: /^放逐 ?3号放逐/ })).toBeVisible();
  await guest.goto(`/g/${id}/fill`);
  await expect(guest.getByRole('heading', { name: '现在不能补全' })).toBeVisible();
  expect((await guest.request.put(`/api/games/${id}/fill`, { headers: { Origin: new URL(guest.url()).origin }, data: { entries: [] } })).status()).toBe(403);
});
