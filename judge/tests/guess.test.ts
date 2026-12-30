import { describe, expect, it } from 'vitest';
import { boards, customId, findBoard, roles } from '../shared/boards.ts';
import { stepName } from '../shared/steps.ts';
import { knownTo } from '../src/known.ts';
import { lineFor } from '../src/voice.tsx';
import { texts } from '../src/i18n.tsx';
import { content, type Role, type RoleName } from '../engine/src/index.ts';
import { Table } from './table.ts';

const BOARD = 'guessRoles';
const real = (t: Table, seat: number) => t.s.game!.state.players[seat - 1]!.role;
const me = (t: Table, seat: number) => t.view(`t${seat}`).game!.me!;
const seatOf = (t: Table, role: string) => t.s.game!.state.players.find((p) => p.role === role)!.seat;
const open = (t: Table, seat: number, step: string) => t.do(`t${seat}`, { type: 'move', skill: 'openEyes', targets: [], choice: step });
const begin = (seed = 1, board = BOARD, players = 9) => {
  const t = Table.start(board, players, seed);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  return t;
};
/** After the talk, everyone votes for this seat, and on until night falls. */
const day = (t: Table, target: number) => {
  while (t.stage.kind !== 'exileVote') step(t);
  for (const x of t.stage.voters) t.do(`t${x}`, { type: 'vote', target });
  while (!['night', 'over'].includes(t.stage.kind)) step(t);
};
const step = (t: Table) => (t.s.game!.endsAt === null ? t.do('t1', { type: 'next' }) : t.wait());

describe('a game in which nobody knows their own role', () => {
  it('shows everyone the role of the next player, and never says their own', () => {
    for (const seed of [1, 2, 3]) {
      const t = Table.start(BOARD, 9, seed);
      expect(t.stage).toEqual({ kind: 'cards', guess: true });
      for (let seat = 1; seat <= 9; seat++) {
        const next = (seat % 9) + 1;
        expect(me(t, seat)).toMatchObject({ cards: [], neighbour: { seat: next, role: real(t, next) } });
        // The role of the next player is the only one in all that the server sends.
        expect(JSON.stringify(t.view(`t${seat}`)).match(/"role":"\w+"/g)).toEqual([`"role":"${real(t, next)}"`]);
        expect(knownTo(t.view(`t${seat}`).game!, seat, 'zh', '')).toEqual({ [next]: expect.objectContaining({ role: real(t, next) }) });
      }
      expect(JSON.stringify(t.view('screen'))).not.toMatch(/"role":"/);
    }
  });

  it('begins with day 1: a talk, a vote, then night 1, and day 2 is the same', () => {
    const t = begin();
    const talks = () => {
      const seen: unknown[] = [];
      while (t.stage.kind !== 'exileVote') { if (t.stage.kind === 'speech') { const { stage, next } = t.view('screen').game!; seen.push([stage.kind === 'speech' && [stage.day, stage.start], next]); } step(t); }
      return seen;
    };
    expect(talks()).toEqual([[[1, 'random'], 'exileVote']]);
    day(t, seatOf(t, 'villager'));
    expect(t.view('screen').game!.stage).toMatchObject({ kind: 'night', night: 1, part: 'fall' });
    expect(t.view('screen').game!.votes).toMatchObject([{ type: 'exileVote', day: 1 }]);
    while (t.stage.kind === 'night') t.wait();
    expect(t.view('screen').game!.stage).toMatchObject({ day: 2 });
    expect(talks()).toEqual([[[2, 'random'], 'exileVote']]);
    expect(t.view('screen').game!.record.filter((e) => 'order' in e).map((e) => e.day)).toEqual([1, 2]);
  });

  it('asks everyone the same at night, and only the player learns what came of it', () => {
    const t = begin();
    const [villager, other] = t.s.game!.state.players.filter((p) => p.role === 'villager').map((p) => p.seat) as [number, number];
    day(t, other);
    t.waitFor('witch', 'wake');
    expect(t.s.game!.endsAt! - t.now).toBe(14_000); // 4 for the judge to ask, then 10
    const living = t.s.game!.state.players.filter((p) => p.alive).map((p) => p.seat);
    for (const seat of living) expect(me(t, seat).turn).toEqual({ skills: [], picks: [], used: [], sealed: false, open: true, chat: null });
    expect(me(t, other).turn).toBeNull();

    const witch = seatOf(t, 'witch');
    const before = living.filter((x) => x !== witch && x !== villager).map((x) => [x, JSON.stringify(t.view(`t${x}`))] as const);
    open(t, witch, 'witch');
    open(t, villager, 'witch');
    for (const [x, was] of before) expect(JSON.stringify(t.view(`t${x}`))).toBe(was);
    expect(me(t, witch)).toMatchObject({ cards: [{ role: 'witch' }], opened: { right: true }, turn: null });
    expect(me(t, villager)).toMatchObject({ cards: [], opened: { step: 'witch', right: false }, turn: null });
    expect(() => open(t, villager, 'witch')).toThrow();
    // Only after the countdown is it her turn, and nobody can wake any more.
    t.wait();
    expect(t.stage).toMatchObject({ part: 'act', step: 'witch', guess: true });
    expect(me(t, witch).turn).toMatchObject({ potions: { save: true, poison: true } });
    for (const seat of living.filter((x) => x !== witch)) expect(me(t, seat).turn).toBeNull();
    expect(() => open(t, living.find((x) => x !== witch && x !== villager)!, 'witch')).toThrow('notNow');
    while (t.stage.kind === 'night') t.wait();
    expect(t.view('screen').game!.seats[villager - 1]!.out).toBe('night');
  });

  it('gives no last words to whoever left at night, not even the first, but does to whoever was exiled', () => {
    const t = begin();
    const [out, wrong] = t.s.game!.state.players.filter((p) => p.role === 'villager').map((p) => p.seat) as [number, number];
    const spoke: number[] = [];
    const go = (until: string) => { while (t.stage.kind !== until) { if (t.stage.kind === 'lastWords') spoke.push(...t.stage.seats); step(t); } };
    go('exileVote');
    for (const x of t.tokens) t.do(x, { type: 'vote', target: out });
    go('night');
    expect(spoke).toEqual([out]);
    t.waitFor('witch', 'wake');
    open(t, wrong, 'witch');
    go('news');
    expect(t.stage).toMatchObject({ dawn: true, events: [{ type: 'nightDeaths', seats: [wrong] }, { type: 'noLastWords' }] });
    go('exileVote');
    expect(spoke).toEqual([out]);
  });

  it('gives the knife to the wolves who woke, and tells them only about each other', () => {
    const t = begin(2);
    day(t, seatOf(t, 'villager'));
    t.waitFor('wolves', 'wake');
    const [a, b, c] = t.s.game!.state.players.filter((p) => p.role === 'wolf').map((p) => p.seat) as [number, number, number];
    const wrong = seatOf(t, 'hunter');
    for (const x of [a, b, wrong]) open(t, x, 'wolves');
    expect(() => t.do(`t${a}`, { type: 'move', skill: 'wolfVote', targets: [c] })).toThrow('notNow');
    t.wait();
    expect(me(t, a).turn!.teammates).toEqual([a, b]);
    expect(me(t, c).turn).toBeNull();
    // Whoever was wrong is out already, though the table only hears of it at daybreak.
    expect(me(t, a).turn!.skills[0]!.seats).not.toContain(wrong);
    expect(() => t.do(`t${a}`, { type: 'move', skill: 'wolfVote', targets: [wrong] })).toThrow('refused');
    expect(t.view('screen').game!.seats[wrong - 1]!.out).toBeNull();
    const prey = seatOf(t, 'seer');
    for (const x of [a, b]) t.do(`t${x}`, { type: 'move', skill: 'wolfVote', targets: [prey] });
    while (t.stage.kind === 'night') t.wait();
    expect(t.view('screen').game!.seats[prey - 1]!.out).toBe('night');
  });

  it('takes every kind of wolf for right when the wolves are called, and calls a special wolf alone only to act', () => {
    const board = customId({ wolf: 1, nightmare: 1, wolfBeauty: 1, seer: 1, witch: 1, hunter: 1, villager: 3 }, 'guess');
    const t = begin(3, board);
    day(t, seatOf(t, 'villager'));
    const [beauty, nightmare, villager] = [seatOf(t, 'wolfBeauty'), seatOf(t, 'nightmare'), t.s.game!.state.players.find((p) => p.role === 'villager' && p.alive)!.seat];
    const asked: string[] = [];
    const calls: string[] = [];
    while (t.stage.kind === 'night') {
      const { stage } = t;
      if (stage.part === 'wake') asked.push(stage.step);
      if (stage.part === 'act') calls.push(lineFor(t.view('screen').game!.stage, texts.zh, 'zh', ''));
      if (stage.part === 'act' && stage.step === 'nightmare') {
        for (const x of [nightmare, villager]) { expect(me(t, x).turn).toBeNull(); expect(() => open(t, x, 'nightmare')).toThrow(); }
      }
      if (stage.part === 'wake' && stage.step === 'wolves') for (const x of [beauty, nightmare, villager]) open(t, x, 'wolves');
      if (stage.part === 'act' && stage.step === 'wolves') {
        expect(me(t, beauty)).toMatchObject({ cards: [{ role: 'wolfBeauty' }], opened: { right: true }, turn: { teammates: [beauty, nightmare].toSorted((a, b) => a - b) } });
        expect(me(t, villager)).toMatchObject({ cards: [], opened: { right: false }, turn: null });
      }
      if (stage.part === 'act' && stage.step === 'wolfBeauty') expect(me(t, beauty).turn!.skills.map((k) => k.skill)).toEqual(['charm']);
      t.wait();
    }
    expect(asked).toEqual(['wolves', 'witch', 'hunter', 'seer']);
    expect(calls[0]).toBe(texts.zh.say.open('梦魇'));
    // From the next night on the Nightmare acts first.
    day(t, seatOf(t, 'hunter'));
    t.waitFor('nightmare');
    expect(me(t, nightmare).turn!.skills.map((k) => k.skill)).toEqual(['fear']);
  });

  /** Where waking is right. */
  const guessedAt = (role: string): object => {
    if (roles[role]!.camp === 'wolf') return { wolves: [] };
    const { joins, night }: Role = content.roles[role as RoleName];
    return joins ?? night;
  };
  it('calls everyone who has a skill, every night, also those who only act by day or on other nights', () => {
    const board = customId({ wolf: 3, lonelyGirl: 1, dancer: 1, detective: 1, dog: 1, knight: 1, bear: 1, alpaca: 1, villager: 2 }, 'guess');
    const t = begin(5, board, 12);
    const night = (wake: Record<string, string> = {}) => {
      const parts: string[] = [];
      while (t.stage.kind === 'night') {
        const { stage } = t;
        if ('step' in stage && stage.step !== 'wolves') parts.push(`${stage.part} ${stage.step}`);
        if (stage.part === 'wake' && wake[stage.step]) open(t, seatOf(t, wake[stage.step]!), stage.step);
        t.wait();
      }
      return parts;
    };
    const only = (...steps: string[]) => steps.flatMap((s) => [`wake ${s}`, `close ${s}`]);
    const full = (s: string) => [`wake ${s}`, `act ${s}`, `close ${s}`];
    const wolves = t.s.game!.state.players.filter((p) => p.role === 'wolf').map((p) => p.seat);
    day(t, seatOf(t, 'alpaca'));
    expect(night({ knight: 'knight' })).toEqual([...full('lonelyGirl'), ...only('dancer', 'dog', 'knight', 'detective', 'bear')]);
    expect(me(t, seatOf(t, 'knight'))).toMatchObject({ cards: [{ role: 'knight' }], opened: { right: true } });
    // Found out in the second night, and still picks an idol: chance does it here.
    day(t, wolves[0]!);
    expect(night({ lonelyGirl: 'lonelyGirl' })).toEqual([...full('lonelyGirl'), ...full('dancer'), ...only('dog', 'knight', 'detective', 'bear')]);
    expect(t.s.game!.state.players[seatOf(t, 'lonelyGirl') - 1]!.follows).not.toBeNull();
    // The Knight knows, so the duel works.
    while (t.stage.kind !== 'speech') step(t);
    t.do(`t${seatOf(t, 'knight')}`, { type: 'move', skill: 'duel', targets: [wolves[1]!] });
    expect(t.s.game!.state.players[wolves[1]! - 1]!.alive).toBe(false);
  });

  const custom = [
    customId({ wolf: 2, wolfKing: 1, seer: 1, witch: 1, hunter: 1, villager: 3 }, 'guess'),
    customId({ wolf: 3, wolfKing: 1, seer: 1, witch: 1, hunter: 1, guard: 1, magician: 1, mirror: 1, villager: 4 }, 'guess'),
    customId({ wolf: 2, villager: 4 }, 'guess'),
    customId({ nightmare: 1, eclipseConsort: 1, wolfBeauty: 1, wolfWitch: 1, seer: 1, witch: 1, hunter: 1, guard: 1, villager: 4 }, 'guess'),
    customId({ gargoyle: 1, hiddenWolf: 1, ravenClaw: 1, seer: 1, witch: 1, hunter: 1, villager: 3 }, 'guess'),
    customId({ masker: 1, wolfKing: 1, wolf: 1, dancer: 1, detective: 1, dog: 1, dreamer: 1, crow: 1, lonelyGirl: 1, villager: 3 }, 'guess'),
    customId({ wolf: 3, wolfWitch: 1, awakenedGuard: 1, foxKit: 1, witcher: 1, pureLady: 1, alchemist: 1, gravekeeper: 1, alpaca: 1, villager: 4 }, 'guess'),
    customId({ wolf: 4, idiot: 1, knight: 1, scapegoat: 1, pufferfish: 1, whiteCat: 1, bear: 1, sequencePrince: 1, curseFox: 1, villager: 4 }, 'guess'),
    customId({ phantomKing: 1, bloodMoon: 1, whiteWolfKing: 1, awakenedWhiteWolfKing: 1, seer: 1, witch: 1, hunter: 1, magician: 1, villager: 4 }, 'guess'),
  ];
  // One board per test: a whole game with every phone's view takes a while on a busy machine.
  it.each([boards.find((b) => b.guess)!, ...custom.map((x) => findBoard(x)!)])('can be played to the end on $id', ({ id, players }) => {
    for (let seed = 1; seed <= 4; seed++) {
      const t = begin(seed, id, players);
      for (let i = 0; i < 600 && t.stage.kind !== 'over'; i++) {
        const { stage } = t;
        expect(lineFor(t.view('screen').game!.stage, texts.zh, 'zh', '')).not.toMatch(/undefined|NaN/);
        if (stage.kind === 'night' && (stage.part === 'wake' || stage.part === 'act')) {
          expect(stepName(stage.step).zh).toBeTruthy();
          for (const x of t.tokens) {
            const seat = t.seat(x);
            if (t.turn(x)?.open && stage.step in guessedAt(real(t, seat)) && (seat + i) % 2) open(t, seat, stage.step);
            for (const k of t.turn(x)?.skills.slice(0, 1) ?? []) t.do(x, { type: 'move', skill: k.skill, targets: k.seats.slice(-k.pick), choice: k.choices[0] });
          }
        }
        if (stage.kind === 'exileVote') for (const x of stage.voters) t.do(`t${x}`, { type: 'vote', target: stage.candidates[(seed * 7 + i) % stage.candidates.length]! });
        if (t.stage === stage) step(t);
      }
      expect(t.stage.kind, `${id} ${seed}`).toBe('over');
    }
  });
});
