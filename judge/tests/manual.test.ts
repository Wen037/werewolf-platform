import { describe, expect, it } from 'vitest';
import { content, engine, type Role } from '../engine/src/index.ts';
import { actionOf, isDayUsable, isNightUsable, NightSkill } from '../engine/src/contract/index.ts';
import { cleanEntries, mayTakeOver, partsFrom, ROLE_SKILLS, SKILLS } from '../shared/fill.ts';
import { boards, findBoard } from '../shared/boards.ts';
import type { Review } from '../shared/review.ts';
import { reviewHtml, reviewTxt } from '../src/review-file.ts';
import { partsOf } from '../src/review-lines.ts';
import { closesAt, stamp } from '../worker/lifetime.ts';
import { finishedGame, ReviewStore } from '../worker/review-store.ts';
import { viewFor, type RoomState } from '../worker/room-state.ts';
import { newTestRoom, testAction } from '../worker/test-room.ts';
import { database } from './database.ts';
import { seen, Table } from './table.ts';

const HOUR = 3_600_000;
const ID = '00000000-0000-4000-8000-000000000001';

/** The first day, with last night's news out. */
function firstDay(board = 'classic', seed = 7) {
  const t = Table.start(board, findBoard(board)!.players, seed);
  t.do('t1', { type: 'nightfall' });
  while (t.stage.kind === 'night') t.wait();
  return t;
}
function afterNews(board = 'classic', seed = 7) {
  const t = firstDay(board, seed);
  for (let i = 0; i < 40 && !ready(t); i++) onward(t);
  expect(ready(t)).toBe(true);
  return t;
}
const ready = (t: Table) => mayTakeOver(t.stage, t.s.game!.record ?? [], false);
function onward(t: Table) {
  if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
  else t.wait();
}
const taken = (board?: string, seed?: number) => { const t = afterNews(board, seed); t.do('t1', { type: 'takeOver' }); return t; };

describe('taking a game over by hand', () => {
  it('waits for the news of the night, and only the host can', () => {
    const t = Table.start('classic', 12, 7);
    expect(() => t.do('t1', { type: 'takeOver' })).toThrow('notNow');
    t.do('t1', { type: 'nightfall' });
    while (t.stage.kind === 'night') {
      expect(() => t.do('t1', { type: 'takeOver' })).toThrow('notNow');
      t.wait();
    }
    // The election comes before the news.
    expect(t.stage.kind).toBe('signup');
    expect(() => t.do('t1', { type: 'takeOver' })).toThrow('notNow');
    while (!ready(t)) onward(t);
    expect(() => t.do('t2', { type: 'takeOver' })).toThrow('notHost');
    t.do('t1', { type: 'takeOver' });
    expect(t.stage.kind).toBe('manual');
  });

  it('shows nobody anything new, also not the host', () => {
    const t = afterNews();
    const views = () => t.tokens.map((x) => { const { me, seats, record, sheriff } = t.view(x).game!; const { day: _d, drawn: _w, ...own } = me!; return { own, seats, record, sheriff }; });
    const before = views();
    t.do('t1', { type: 'takeOver' });
    expect(views()).toEqual(before);
    for (const x of [...t.tokens, 'screen']) {
      const { game } = t.view(x);
      expect(game).toMatchObject({ stage: { kind: 'manual' }, endsAt: null, next: null, back: null, review: null });
      expect(game).not.toHaveProperty('fill');
      expect(JSON.stringify(game)).not.toContain('paused');
    }
  });

  it('stops everything else', () => {
    const t = taken();
    for (const a of [{ type: 'next' }, { type: 'goBack' }, { type: 'vote', target: 2 }, { type: 'nightfall' }, { type: 'carryOn' }, { type: 'takeOver' }] as const) expect(() => t.do('t1', a), a.type).toThrow('notNow');
    expect(() => t.do('t2', { type: 'reveal', winner: 'good' })).toThrow('notHost');
    expect(() => t.do('t2', { type: 'resume' })).toThrow('notHost');
    expect(() => t.do('t1', { type: 'reveal', winner: 'fox' })).toThrow('badRequest');
  });

  it('can go back to the site, in every stage of the day where it can be taken over', () => {
    const t = afterNews();
    const kinds = new Set<string>();
    for (let i = 0; i < 40 && t.stage.kind !== 'night' && t.stage.kind !== 'over'; i++) {
      const { stage, state, endsAt } = t.s.game!;
      const { back } = t.view('t1').game!;
      kinds.add(stage.kind);
      t.do('t1', { type: 'takeOver' });
      t.now += HOUR;
      t.do('t1', { type: 'resume' });
      expect(t.stage).toEqual(stage);
      expect(t.s.game!.state).toEqual(state);
      expect(t.view('t1').game!.back).toBe(back);
      if (endsAt === null) expect(t.s.game!.endsAt).toBeNull();
      else expect(t.s.game!.endsAt).toBeGreaterThan(t.now);
      onward(t);
    }
    expect([...kinds]).toEqual(expect.arrayContaining(['news', 'speech', 'exileVote']));
  });

  it('shows all roles to everyone at once, without scores, and there is no way back', () => {
    const t = taken();
    t.do('t1', { type: 'reveal', winner: 'wolf' });
    const { stage } = t.s.game!;
    if (stage.kind !== 'over') throw new Error('not over');
    const camp = (roles: string[]) => (content.roles as Record<string, Role>)[roles[0]!]!.camp;
    expect(stage.winners).toEqual(stage.players.filter((p) => camp(p.roles) === 'wolf').map((p) => p.seat));
    expect(stage).toMatchObject({ manual: true, mvp: [] });
    for (const x of [...t.tokens, 'screen']) expect(t.view(x).game!.stage).toEqual(t.view('t1').game!.stage);
    expect(() => t.do('t1', { type: 'resume' })).toThrow('notNow');
    expect(() => t.do('t1', { type: 'goBack' })).toThrow('notNow');
    // Only the host's phone gets the key.
    expect(t.view('t1').game!.fill).toBeTruthy();
    for (const x of ['t2', 'screen']) expect(t.view(x).game).not.toHaveProperty('fill');
  });

  it('keeps the room for four hours, because nobody touches the site', () => {
    const t = taken();
    const s = stamp(null, t.s, 2 * HOUR);
    expect(closesAt(s, 2 * HOUR)).toBe(6 * HOUR);
  });

  it('works on every board in a test room', () => {
    for (const b of boards) {
      let now = 1000, r = 11;
      const outside = () => ({ now, seed: () => (r = (r * 48271) % 2147483647), id: () => ID, online: new Set<string>() });
      const host = { token: 'host', watching: null };
      let s: RoomState = testAction(newTestRoom('4821', '375', b.id, 'host', '房主', 'a1'), host, { type: 'start' }, [], outside());
      for (let i = 0; i < 200 && !mayTakeOver(s.game!.stage, s.game!.record ?? [], false) && s.game!.stage.kind !== 'over'; i++) { now += 1000; s = testAction(s, host, { type: 'skipStage' }, [], outside()); }
      if (s.game!.stage.kind === 'over') continue;
      s = testAction(s, host, { type: 'takeOver' }, [], outside());
      expect(() => testAction(s, host, { type: 'skipStage' }, [], outside())).toThrow('notNow');
      s = testAction(s, host, { type: 'reveal', winner: 'good' }, [], outside());
      expect(viewFor(s, 'host', seen('host')).game!.stage.kind, b.id).toBe('over');
    }
  });
});

describe('completing the review', () => {
  async function stored(account?: number) {
    const { sqlite, db } = database();
    sqlite.exec("INSERT INTO accounts (id, google_id, name, avatar, created_at) VALUES (1, 'g1', '房主', 'a1', 0), (2, 'g2', '小满', 'a2', 0)");
    const t = taken();
    t.do('t1', { type: 'reveal', winner: 'good' });
    const s = { ...t.s, members: { ...t.s.members, t1: { ...t.s.members.t1!, account } } };
    const reviews = new ReviewStore(db);
    await reviews.add(finishedGame(s)!, 5000);
    return { t, reviews, sqlite, id: s.game!.id, key: s.game!.manual!.key };
  }
  const entries = [
    { type: 'nightDeaths', day: 2, seats: [4, 9] },
    { type: 'exiled', day: 1, seat: 3 },
    { type: 'exileVote', day: 1, round: 1, votes: { 1: 3, 2: 3, 5: null } },
    { type: 'check', night: 2, by: 6, targets: [2], result: 'good' },
    { type: 'check', night: 2, by: 6, targets: [5] },
    { type: 'packKnife', night: 2, target: 4 },
    { type: 'note', day: 2, text: '  平票  没有人走 ' },
  ];

  it.each([['with an account', 1], ['without one', undefined]])('adds to what the site recorded, %s', async (_, account) => {
    const { reviews, id, key } = await stored(account);
    const before = (await reviews.find(id))!;
    expect(before.manual).toEqual({ day: 1, out: expect.any(Array), until: 5000 + 24 * HOUR, filled: false });
    expect(before.events.at(-1)).toMatchObject({ type: 'takeOver', day: 1 });
    expect(await reviews.mayFill(id, key, null, 6000)).toBe(true);
    expect(await reviews.fill(id, entries)).toBe(true);
    const after = (await reviews.find(id))!;
    expect(after.events.slice(0, before.events.length)).toEqual(before.events);
    expect(after.events.slice(before.events.length).map((e) => [e.type, e.added])).toEqual(['exileVote', 'exiled', 'packKnife', 'check', 'check', 'nightDeaths', 'note'].map((x) => [x, true]));
    expect(after).toMatchObject({ lastDay: 2, manual: { filled: true } });

    const day = partsOf(after, 1, 'zh').at(-1)!;
    expect(day.lines.map((l) => l.text)).toEqual(expect.arrayContaining(['房主接管，以下为补录', '1.2投3，5弃票', '3号放逐']));
    const [night, second] = partsOf(after, 2, 'zh');
    expect(night).toMatchObject({ title: '第 2 夜 · 房主补录' });
    expect(night!.lines.map((l) => l.text)).toEqual(['刀4', '验2好人', '验5']);
    expect(second!.lines.map((l) => l.text)).toEqual(['夜死4.9', '平票 没有人走']);
    for (const lang of ['zh', 'en'] as const) {
      const info = { lang, brand: 'x', room: 'x', link: null };
      for (const file of [reviewTxt(after, info), reviewHtml(after, new Map(), info)]) {
        expect(file).not.toMatch(/undefined|NaN|\[object/);
        expect(file).not.toContain(lang === 'zh' ? '得分】' : '【Scores】');
      }
    }
    // Saving again replaces what was added, and nothing else.
    expect(await reviews.fill(id, [])).toBe(true);
    expect(await reviews.find(id)).toEqual(before);
  });

  it('lets in the host alone, for 24 hours', async () => {
    const { reviews, id, key } = await stored(1);
    expect(await reviews.mayFill(id, null, 1, 6000)).toBe(true);
    expect(await reviews.mayFill(id, null, 2, 6000)).toBe(false);
    expect(await reviews.mayFill(id, 'wrong', null, 6000)).toBe(false);
    expect(await reviews.mayFill(id, null, null, 6000)).toBe(false);
    expect(await reviews.mayFill(id, key, 1, 5000 + 24 * HOUR)).toBe(false);
    expect(JSON.stringify(await reviews.find(id))).not.toMatch(/key|hash/);
  });

  it('has nobody without an account own a game of a guest', async () => {
    const { reviews, id } = await stored();
    expect(await reviews.mayFill(id, null, null, 6000)).toBe(false);
    expect(await reviews.mayFill(id, null, 1, 6000)).toBe(false);
  });

  it('forgets what was added together with a guest’s game', async () => {
    const { t, reviews, sqlite } = await stored();
    const game = finishedGame(t.s)!;
    await reviews.add({ ...game, id: ID.replace(/1$/, '2') }, 5000 + 40 * 24 * HOUR);
    expect(sqlite.prepare('SELECT count(*) AS n FROM manual_games').get()!.n).toBe(1);
  });

  it('refuses anything odd', () => {
    const on = { board: 'classic', day: 1 };
    expect(cleanEntries(entries, on)).toHaveLength(entries.length);
    for (const bad of [
      'x', [null], [{ type: 'hands', night: 2 }], [{ type: 'toString', night: 2 }], [{ type: 'exiled', day: 1 }], [{ type: 'exiled', day: 1, seat: 13 }], [{ type: 'exiled', day: 1, night: 2, seat: 3 }],
      [{ type: 'check', night: 1, by: 6, targets: [2] }], [{ type: 'check', night: 2, by: 6, targets: [2, 3] }], [{ type: 'check', night: 2, by: 6, targets: [2], result: '<b>' }], [{ type: 'check', day: 2, by: 6, targets: [2] }],
      [{ type: 'nightDeaths', day: 2, seats: [4, 4] }], [{ type: 'nightDeaths', day: 99, seats: [] }], [{ type: 'note', day: 1, text: 'x'.repeat(41) }], [{ type: 'exileVote', day: 1, round: 1, votes: { a: 3 } }],
      Array(301).fill(entries[1]),
    ]) expect(cleanEntries(bad, on), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
    expect(cleanEntries([{ type: 'exiled', day: 1, seat: 3, added: false, public: false, x: 1 }], on)).toEqual([{ type: 'exiled', public: true, day: 1, seat: 3 }]);
  });

  it('puts the night after the day where the game begins by day', () => {
    const order = (id: string) => partsFrom(1, 2, findBoard(id)!).map((p) => p.time + p.n);
    expect(order('classic')).toEqual(['day1', 'night2', 'day2']);
    expect(order('guessRoles')).toEqual(['day1', 'night1', 'day2', 'night2']);
  });

  it('knows every skill that the roles of the engine have', () => {
    for (const [id, r] of Object.entries(content.roles as Record<string, Role>)) {
      const own = [...Object.values(r.night).flat(), ...r.skills].filter((k) => (isNightUsable(k) && k instanceof NightSkill) || (isDayUsable(k) && ['revive', 'wardByDay', 'induce'].includes(k.id)));
      for (const k of own) {
        expect(ROLE_SKILLS[id], `${id} ${k.id}`).toContain(actionOf(k));
        if (k instanceof NightSkill) expect(SKILLS[actionOf(k)]!.pick, k.id).toBe(k.pick);
      }
    }
    expect(engine).toBeTruthy();
    for (const k of Object.values(ROLE_SKILLS).flat()) expect(SKILLS).toHaveProperty(k);
  });

  it('has words for every skill and event in both languages', () => {
    const players = findBoard('classic')!.players;
    const all = [
      ...Object.entries(SKILLS).map(([type, k]) => ({ type, ...(k.day ? { day: 2 } : { night: 2 }), by: 1, targets: [2, 3, 4].slice(0, k.pick), target: 2, ...(k.choices === 'gift' && { choice: 'check' }), ...(k.choices === 'card' && { choice: 'seer' }) })),
      ...['noExile', 'badgeTorn', 'badgePassed', 'shoot', 'accuse', 'followed', 'sting', 'idiotRevealed', 'selfDestruct', 'sheriffElected', 'duel'].map((type) => ({ type, day: 2, by: 1, target: 2, seat: 3, seats: [4], targets: [5], hit: true })),
    ];
    const events = cleanEntries(all, { board: 'classic', day: 1 })!.map((e) => ({ ...e, added: true as const }));
    const review: Review = {
      board: 'classic', code: '1', winner: 'good', lastDay: 2, endedAt: 0, events, manual: { day: 1, out: [], until: 0, filled: true },
      players: Array.from({ length: players }, (_, i) => ({ seat: i + 1, name: 'x', avatar: 'a', roles: ['villager'], won: true, mvp: false, score: 0, items: [] })),
    };
    for (const lang of ['zh', 'en'] as const) for (const { text } of partsOf(review, 2, lang).flatMap((p) => p.lines)) {
      expect(text).not.toMatch(/undefined|null|NaN|\[object|^$/);
      if (lang === 'zh') expect(text).not.toMatch(/[a-z]/i);
    }
  });
});
