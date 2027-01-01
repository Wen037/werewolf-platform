import { expect, test } from '@playwright/test';
import { boards } from '../../shared/boards.ts';
import type { RoomView } from '../../shared/protocol.ts';
import { dayTexts } from '../../src/day-text.ts';
import { stepper } from '../e2e/helpers.ts';

// Use a local dev server with the guest review tables initialized.
for (const [index, board] of boards.entries()) for (const route of ['host', 'switch']) {
  test(board.id + ' ' + route, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.name));
    page.on('console', (e) => { if (e.type() === 'error') errors.push(e.type()); });
    let room: RoomView | undefined;
    page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
      if (typeof payload === 'string' && payload.startsWith('{')) {
        const m = JSON.parse(payload);
        if (m.type === 'room') room = m.room;
      }
    }));
    const step = await stepper(page);
    await page.goto('/test');
    await page.getByRole('radio').nth(index + 1).check();
    await page.getByRole('button', { name: '开测试房间' }).click();
    await page.getByRole('button', { name: '开始游戏' }).click();
    const seats = page.getByRole('group', { name: '切换到谁的手机' }).getByRole('button');
    await expect(seats).toHaveCount(board.players);
    expect(room?.board).toBe(board.id);
    const next = page.getByRole('button', { name: '下一步', exact: true });
    const game = () => room!.game!;
    if (route === 'switch') {
      await seats.last().click();
      await expect(seats.last()).toHaveAttribute('aria-pressed', 'true');
      await page.reload();
      await expect(seats).toHaveCount(board.players);
    }
    for (let i = 0; i < 600; i++) {
      const { stage } = game();
      if (stage.kind === 'over') break;
      if (stage.kind === 'night' && stage.part === 'dawn') await expect(next).toBeDisabled();
      else await expect(next).toBeEnabled();
      if (route === 'switch' && stage.kind === 'night' && stage.part === 'act') {
        const active = room!.tester!.seats.findIndex((s) => s.acting);
        if (active >= 0) {
          await seats.nth(active).click();
          await expect(seats.nth(active)).toHaveAttribute('aria-pressed', 'true');
        }
      }
      if (stage.kind === 'news') {
        for (const event of stage.events) {
          if (event.type !== 'gameOver') expect(game().record.some((r) => 'event' in r && r.event.type === event.type)).toBe(true);
        }
      }
      await step();
    }
    const { stage } = game();
    if (stage.kind !== 'over') throw Error('Game did not finish');
    const title = dayTexts.zh.won[stage.winner]!;
    await expect(next).toBeDisabled();
    await expect(page.locator('main h1')).toHaveText(title);
    expect(dayTexts.zh.say(stage)).toContain(title);
    await expect.poll(() => game().review).toBeTruthy();
    const review = await (await page.request.get('/api/games/' + game().review)).json();
    expect(review).toMatchObject({ board: board.id, winner: stage.winner, lastDay: stage.day });
    expect(review.players).toHaveLength(board.players);
    for (const p of stage.players) expect(review.players).toContainEqual(expect.objectContaining({ seat: p.seat, score: p.score }));
    expect(errors).toEqual([]);
  });
}
