import { describe, expect, it } from 'vitest';
import { boards } from '../shared/boards.ts';
import { linesOf } from '../src/review-text.ts';
import type { Review } from '../shared/review.ts';
import { finishedGame, ReviewStore } from '../worker/review-store.ts';
import { newTestRoom, testAction } from '../worker/test-room.ts';
import { viewFor, type RoomState } from '../worker/room-state.ts';
import { customBoards } from './custom-boards.ts';
import { database } from './database.ts';
import { seen } from './table.ts';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

/** Simulated players finish a game, and then the room is treated as a real one with a signed-in host. */
function played(board: string, seed: number): RoomState {
  let now = 1000;
  let r = seed;
  const outside = () => ({ now, seed: () => (r = (r * 48271) % 2147483647), id: () => ID, online: new Set<string>() });
  const host = { token: 'host', watching: null };
  let s = testAction(newTestRoom('4821', '375', board, 'host', '房主', 'a1', 1), host, { type: 'start' }, [], outside());
  while (s.game!.stage.kind !== 'over') {
    now += 1000;
    s = testAction(s, host, { type: 'skipStage' }, [], outside());
  }
  const { test: _test, ...real } = s;
  return real;
}
function store() {
  const { sqlite, db } = database();
  sqlite.exec("INSERT INTO accounts (id, google_id, name, avatar, created_at) VALUES (1, 'g1', '房主', 'a1', 0), (2, 'g2', '小满', 'a2', 0)");
  const count = (table: string) => Object.values(sqlite.prepare(`SELECT count(*) FROM ${table}`).get()!)[0];
  return { reviews: new ReviewStore(db), sqlite, count };
}

describe('storing a finished game', () => {
  it.each([...boards, ...customBoards(26)])('$id: the review is complete, and every line has words in both languages', async (b) => {
    const { reviews } = store();
    for (let seed = 1; seed <= 5; seed++) {
      const s = played(b.id, seed);
      const id = ID.replace(/^./, String(seed));
      const { stage } = s.game!;
      if (stage.kind !== 'over') throw new Error('not over');
      await reviews.add({ ...finishedGame(s)!, id }, 5000);
      const review = (await reviews.find(id))!;
      expect(review).toMatchObject({ board: b.id, code: '4821', winner: stage.winner, lastDay: stage.day, endedAt: 5000 });
      expect(review.players).toEqual(stage.players.map((p) => ({
        ...p, name: p.seat === 1 ? '房主' : `Bot ${p.seat}`, avatar: p.seat === 1 ? 'a1' : `bot-${p.seat}`, won: stage.winners.includes(p.seat), mvp: stage.mvp.includes(p.seat),
      })));
      for (const lang of ['zh', 'en'] as const) for (const text of allText(review, lang)) {
        expect(text).not.toMatch(/undefined|null|NaN|\[object/);
        if (lang === 'zh') expect(text).not.toMatch(/[a-z]/i);
      }
    }
  });

  it('stores a game once, even when it is sent again', async () => {
    const { reviews, count } = store();
    const g = finishedGame(played('classic', 3))!;
    await reviews.add(g);
    const before = ['games', 'game_players', 'game_cards', 'score_items', 'game_reviews'].map(count);
    expect(before.slice(0, 3)).toEqual([1, 12, 12]);
    await reviews.add(g);
    expect(['games', 'game_players', 'game_cards', 'score_items', 'game_reviews'].map(count)).toEqual(before);
  });

  it('counts one account for one seat, and shows no accounts to visitors', async () => {
    const { reviews, sqlite } = store();
    const s = played('classic', 3);
    const members = Object.fromEntries(Object.entries(s.members).map(([t, m]) => [t, m.seat === 2 || m.seat === 3 ? { ...m, account: 2 } : m]));
    await reviews.add(finishedGame({ ...s, members })!);
    expect(sqlite.prepare('SELECT seat, account_id FROM game_players WHERE account_id IS NOT NULL ORDER BY seat').all().map((x) => ({ ...x }))).toEqual([{ seat: 1, account_id: 1 }, { seat: 2, account_id: 2 }]);
    expect(JSON.stringify(await reviews.find(ID))).not.toMatch(/account/);
  });

  it('keeps nothing from an unfinished game, or a game that is already stored', () => {
    const s = played('classic', 3);
    expect(finishedGame(s)).not.toBeNull();
    expect(finishedGame({ ...s, game: null })).toBeNull();
    expect(finishedGame({ ...s, game: { ...s.game!, stage: { kind: 'cards' } } })).toBeNull();
    expect(finishedGame({ ...s, game: { ...s.game!, kept: true } })).toBeNull();
  });

  it('keeps a test game and a game without a sign-in for a while, apart from the others', async () => {
    const { reviews, sqlite, count } = store();
    const s = played('dualIdentity', 3);
    await reviews.add(finishedGame(s)!, 5000);
    const full = await reviews.find(ID);
    sqlite.exec('DELETE FROM game_reviews; DELETE FROM score_items; DELETE FROM game_cards; DELETE FROM game_players; DELETE FROM games');
    const guests = [{ ...s, test: { taken: [] } }, { ...s, members: { ...s.members, host: { ...s.members.host!, account: undefined } } }];
    for (const [i, guest] of guests.entries()) {
      const id = ID.replace(/^./, String(i + 1));
      await reviews.add({ ...finishedGame(guest)!, id }, 5000);
      expect(await reviews.find(id)).toEqual({ ...full, guest: true });
    }
    expect([count('games'), count('guest_reviews')]).toEqual([0, 2]);
    await reviews.add({ ...finishedGame(guests[0]!)!, id: ID }, 5000 + 31 * 86_400_000);
    expect(count('guest_reviews')).toBe(1);
  });

  it('gives the link to the table only once the game is stored', () => {
    const s = played('classic', 3);
    const link = (x: RoomState) => viewFor(x, 'bot-2', seen()).game!.review;
    expect(link(s)).toBeNull();
    expect(link({ ...s, game: { ...s.game!, kept: true } })).toBe(ID);
  });

  it('finds nothing for a wrong link', async () => {
    expect(await store().reviews.find(ID)).toBeNull();
  });
});

const allText = (review: Review, lang: 'zh' | 'en') =>
  Array.from({ length: review.lastDay + 1 }, (_, i) => i + 1).flatMap((n) => [...linesOf(review, { night: n }, lang), ...linesOf(review, { day: n }, lang)].map((l) => `${l.who} ${l.text}`));
