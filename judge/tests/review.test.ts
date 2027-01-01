import { describe, expect, it } from 'vitest';
import { boards } from '../shared/boards.ts';
import { fileName, reviewHtml, reviewTxt } from '../src/review-file.ts';
import { LINE_MAX, linesOf, lineTexts } from '../src/review-lines.ts';
import { daysOf, pointsText, reviewTexts, scoreText } from '../src/review-text.ts';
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
  it.each([...boards, ...customBoards(26), ...customBoards(26, 'two')])('$id: the review is complete, and every line has words in both languages', async (b) => {
    const { reviews } = store();
    for (let seed = 1; seed <= 5; seed++) {
      const s = played(b.id, seed);
      const id = ID.replace(/^./, String(seed));
      const { stage } = s.game!;
      if (stage.kind !== 'over') throw new Error('not over');
      await reviews.add({ ...finishedGame(s)!, id }, 5000);
      const review = (await reviews.find(id))!;
      expect(review).toMatchObject({ board: b.id, code: '4821', winner: stage.winner, lastDay: stage.day + (b.guess ? 1 : 0), endedAt: 5000 });
      expect(review.players).toEqual(stage.players.map((p) => ({
        ...p, name: p.seat === 1 ? '房主' : `Bot ${p.seat}`, avatar: p.seat === 1 ? 'a1' : expect.stringMatching(`^bot-${p.seat}(-\\d+)?$`), won: stage.winners.includes(p.seat), mvp: stage.mvp.includes(p.seat),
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

  it('lists the games of an account for 30 days, also when the host was not signed in', async () => {
    const { reviews, count } = store();
    const day = 86_400_000;
    const s = played('dualIdentity', 3);
    const as = (accounts: Record<number, number>): RoomState => ({
      ...s, members: Object.fromEntries(Object.entries(s.members).map(([t, m]) => [t, { ...m, account: accounts[m.seat!] }])),
    });
    const id = (n: number) => ID.replace(/^./, String(n));
    const add = (n: number, room: RoomState, at: number) => reviews.add({ ...finishedGame(room)!, id: id(n) }, at);
    await add(1, as({ 1: 1, 2: 2 }), day);
    await add(2, as({ 2: 2 }), 2 * day);
    await add(3, { ...as({ 1: 1, 2: 2 }), test: { taken: [] } }, 3 * day);
    // A host without a seat.
    const watching = finishedGame(as({ 2: 2 }))!;
    await reviews.add({ ...watching, id: id(4), host: 1 }, 4 * day);

    const { players } = (await reviews.find(id(1)))!;
    const mine = (seat: number) => ({ seat, roles: players[seat - 1]!.roles, won: players[seat - 1]!.won });
    expect(mine(2).roles).toHaveLength(2);
    const game = (n: number, seat: number | null) => ({ id: id(n), board: 'dualIdentity', winner: watching.winner, endedAt: n * day, mine: seat && mine(seat) });
    expect(await reviews.history(2, 5 * day)).toEqual([game(4, 2), game(2, 2), game(1, 2)]);
    expect(await reviews.history(1, 5 * day)).toEqual([game(4, null), game(1, 1)]);
    expect(await reviews.history(2, 31.5 * day)).toEqual([game(4, 2), game(2, 2)]);
    expect(await reviews.history(2, 40 * day)).toEqual([]);

    // The note about who played goes with the review.
    expect(count('guest_review_players')).toBe(1);
    await add(5, as({}), 40 * day);
    expect([count('guest_reviews'), count('guest_review_players')]).toEqual([1, 0]);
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

describe('the lines of a review are short', () => {
  it.each([...boards, ...customBoards(26)])('$id: at most 10 characters, apart from lists of seats', async (b) => {
    for (let seed = 1; seed <= 5; seed++) {
      const { reviews } = store();
      await reviews.add(finishedGame(played(b.id, seed))!);
      const g = (await reviews.find(ID))!;
      for (const x of Array.from({ length: g.lastDay + 1 }, (_, i) => i + 1).flatMap((n) => [...linesOf(g, { night: n }, 'zh'), ...linesOf(g, { day: n }, 'zh')])) {
        const items = x.heading ? x.text.split('，') : [x.who + x.text];
        for (const item of items) expect([...item.replace(/\d+(\.\d+)+/, '1.2')].length, item).toBeLessThanOrEqual(LINE_MAX);
      }
    }
  });

  it('every skill has short words too', () => {
    for (const lang of ['zh', 'en'] as const) expect(Object.keys(lineTexts[lang].did)).toEqual(Object.keys(reviewTexts[lang].did));
  });

  const review = {
    board: 'classic', lastDay: 1, players: [{ roles: ['knight'] }, { roles: ['wolfKing'] }, { roles: ['villager'] }, { roles: ['pureLady'] }],
    events: [
      { type: 'openEyes', public: false, night: 1, by: 2, choice: 'wolves', result: true },
      { type: 'packKnife', public: false, night: 1, votes: { 2: 1 }, target: 1 },
      { type: 'openEyes', public: false, night: 1, by: 3, choice: 'wolves', result: false },
      { type: 'openEyes', public: false, night: 1, by: 1, choice: 'knight', result: true },
      { type: 'openEyes', public: false, night: 1, by: 4, choice: 'pureLady', result: true },
      { type: 'check', public: false, night: 1, by: 4, target: 2, result: 'wolfKing' },
    ],
  } as unknown as Review;
  it('waking up is left out for whoever then used a skill', () => {
    expect(linesOf(review, { night: 1 }, 'zh').map((l) => l.who + l.text)).toEqual(['狼人2刀1', '3号平民睁狼人失败', '1号骑士睁眼成功', '4号纯白之女验2狼王']);
  });

  it('a review only tells the base and the rest of a score', () => {
    const items = [{ key: 'lose', points: -3 }, { key: 'voteEnemy', points: 0.5 }, { key: 'skillGood', points: 0.5 }];
    expect(scoreText(items, 'zh')).toBe('基础-3，修正+1');
    expect(scoreText([{ key: 'win', points: 3 }], 'zh')).toBe('基础+3，修正0');
  });

  it('on the own phone, points for the same thing are added up', () => {
    const items = [{ key: 'win', points: 3 }, { key: 'voteEnemy', points: 0.5 }, { key: 'skillBad', points: -0.5 }, { key: 'voteEnemy', points: 0.5 }];
    expect(pointsText(items, 'zh')).toBe('胜利+3，投狼+1，技能误伤-0.5');
  });
});

describe('saving a review as a file', () => {
  const info = { lang: 'zh', brand: '坡の狼人杀', room: '房间 4821', link: `https://judge.werewolf.sg/g/${ID}` } as const;
  const saved = async (board = 'classic') => {
    const { reviews } = store();
    await reviews.add(finishedGame(played(board, 3))!, Date.UTC(2026, 11, 24, 4));
    return (await reviews.find(ID))!;
  };
  const escaped = (text: string) => text.replaceAll('&', '&amp;').replaceAll("'", '&#39;');

  it.each(['zh', 'en'] as const)('both files have every line, player and score of the game (%s)', async (lang) => {
    for (const board of ['classic', 'dualIdentity', customBoards(1)[0]!.id]) {
      const review = await saved(board);
      const txt = reviewTxt(review, { ...info, lang });
      const html = reviewHtml(review, new Map(), { ...info, lang });
      const lines = daysOf(review).flatMap((n) => [...linesOf(review, { night: n }, lang), ...linesOf(review, { day: n }, lang)]);
      expect(lines.length).toBeGreaterThan(3);
      for (const text of [...lines.flatMap((l) => [l.who, l.text]), ...review.players.map((p) => p.name), info.link]) {
        expect(txt).toContain(text);
        expect(html).toContain(escaped(text));
      }
      for (const file of [txt, html]) expect(file).not.toMatch(/undefined|null|NaN|\[object/);
    }
  });

  it('a name cannot put code into the page', async () => {
    const review = await saved();
    review.players[1]!.name = '<img src=x onerror="alert(1)">';
    const html = reviewHtml(review, new Map([['a1', '"><script>']]), info);
    expect(html).not.toMatch(/<img src=x|<script/);
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  });

  it.each(['zh', 'en'] as const)('exports a mixed-language name exactly once per field (%s)', async (lang) => {
    const review = await saved();
    const name = "小狼🌙 & <A> \"B\" O'Neil";
    review.players[0]!.name = name;
    expect(reviewTxt(review, { ...info, lang })).toContain(name);
    const html = reviewHtml(review, new Map(), { ...info, lang });
    expect(html).toContain('小狼🌙 &amp; &lt;A&gt; &quot;B&quot; O&#39;Neil');
    expect(html).not.toContain(name);
  });

  it('leaves out the link when the review is only kept for a while', async () => {
    const review = await saved();
    expect(reviewTxt(review, { ...info, link: null })).not.toContain('在线复盘');
    expect(reviewHtml(review, new Map(), { ...info, link: null })).not.toContain('<a ');
  });

  it('the file name says which game it is', async () => {
    const name = fileName(await saved(), info, 'txt');
    expect(name).toMatch(/^复盘 .+ 2026-12-24 房间 4821\.txt$/);
    expect(name).not.toMatch(/[\\/:*?"<>|]/);
  });
});

const allText = (review: Review, lang: 'zh' | 'en') =>
  Array.from({ length: review.lastDay + 1 }, (_, i) => i + 1).flatMap((n) => [...linesOf(review, { night: n }, lang), ...linesOf(review, { day: n }, lang)].map((l) => `${l.who} ${l.text}`));
