import { describe, expect, it } from 'vitest';
import type { Stage } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { Table } from './table.ts';

const drawn = (t: Table, token: string) => t.view(token).game!.me!.drawn;
const others = (t: Table, but: string) => t.tokens.filter((x) => x !== but);
function begin(board: string, seed = 3) {
  const t = Table.start(board, 12, seed);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  return t;
}
const go = (t: Table, done: (s: Stage) => boolean) => {
  for (let i = 0; !done(t.stage); i++) {
    expect(i, 'never got there').toBeLessThan(200);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
};
const check = (s: Stage) => s.kind === 'signup' && s.dawn;

describe('what chance picked', () => {
  it.each([['classicMixed', 'lonelyGirl', 'worship'], ['merchant', 'merchant', 'gift'], ['awakenedGargoyle', 'awakenedGargoyle', 'convert']] as const)('on %s is told to its owner during the sign-up, and nobody waits for it', (board, role, skill) => {
    const t = begin(board);
    const owner = t.who(role);
    go(t, check);
    expect(t.s.game!.endsAt! - t.now).toBe(board === 'awakenedGargoyle' ? 18_000 : 14_000);
    const [pick] = drawn(t, owner);
    expect(pick).toMatchObject({ skill, targets: [expect.any(Number)] });
    // It is what the review will say too.
    expect(t.s.game!.state.log.find((e) => e.type === skill)).toMatchObject({ by: t.seat(owner), target: pick!.targets[0] });
    for (const x of others(t, owner)) expect(drawn(t, x)).toEqual([]);
    expect(JSON.stringify(t.view('screen'))).not.toMatch(/drawn|woke/);
    t.wait();
    expect(drawn(t, owner)).toEqual([]);
  });

  it('is not shown to somebody who chose, and nobody else can tell', () => {
    const pick = (choose: boolean) => {
      const t = begin('classicMixed');
      const owner = t.who('lonelyGirl');
      t.waitFor('lonelyGirl');
      if (choose) t.do(owner, { type: 'choose', skill: 'worship', targets: [t.turn(owner)!.skills[0]!.seats[0]!] });
      go(t, check);
      return { t, owner };
    };
    const chose = pick(true);
    expect(drawn(chose.t, chose.owner)).toEqual([]);
    const { t, owner } = pick(false);
    for (const x of others(t, owner)) expect(t.view(x)).toEqual(chose.t.view(x));
  });

  it('shows the Awakened Gargoyle whom it turned for the rest of the night', () => {
    const t = begin('awakenedGargoyle');
    const owner = t.who('awakenedGargoyle');
    t.waitFor('awakened');
    expect(drawn(t, owner)).toEqual([]);
    t.wait();
    while (t.stage.kind === 'night') {
      expect(drawn(t, owner)).toMatchObject([{ skill: 'convert' }]);
      for (const x of others(t, owner)) expect(drawn(t, x)).toEqual([]);
      t.wait();
    }
    const turned = t.tokens.filter((x) => t.view(x).game!.me!.turned);
    expect(turned.map(t.seat)).toEqual(drawn(t, owner)[0]!.targets);
  });

  it('tells the Dancer every morning from the second, along with who died and without a wait', () => {
    const t = begin('dance');
    const owner = t.who('dancer');
    const last = () => t.s.game!.state.log.findLast((e) => e.type === 'dance');
    go(t, (s) => s.kind === 'signup');
    expect(last()).toBeUndefined();
    go(t, (s) => s.kind === 'night' && s.night === 2 && s.part === 'dawn');
    const before = t.view('screen').game!;
    t.wait();
    expect(t.stage).toMatchObject({ kind: 'news', day: 2, dawn: true });
    expect(drawn(t, owner)).toEqual([{ skill: 'dance', targets: last()!.targets }]);
    for (const x of others(t, owner)) expect(drawn(t, x)).toEqual([]);
    const { stage, seats, record } = t.view('screen').game!;
    if (stage.kind !== 'news') throw new Error(`got ${stage.kind}`);
    const dead = stage.events.flatMap((e) => (e.type === 'nightDeaths' ? e.seats : []));
    expect(dead.length).toBeGreaterThan(0);
    for (const x of dead) {
      expect(before.seats[x - 1]!.out).toBeNull();
      expect(seats[x - 1]!.out).toBe('night');
    }
    expect(record.length).toBeGreaterThan(before.record.length);
  });

  it('tells the Dreamer every morning, and nobody else', () => {
    const t = begin('dreamer');
    const owner = t.who('dreamer');
    go(t, check);
    const [pick] = drawn(t, owner);
    expect(pick).toMatchObject({ skill: 'dream', targets: [expect.any(Number)] });
    for (const x of [...others(t, owner), 'screen']) expect(JSON.stringify(t.view(x))).not.toMatch(/"dream"|sleeper/);
    expect(dayTexts.zh.say(t.stage as DayStage)).toBe('天亮了，请上警玩家点击上警。');
    go(t, (s) => s.kind === 'news' && s.dawn);
    expect(t.stage).toMatchObject({ kind: 'news', day: 2 });
    expect(drawn(t, owner)).toMatchObject([{ skill: 'dream' }]);
    for (const x of [...others(t, owner), 'screen']) expect(JSON.stringify(t.view(x))).not.toMatch(/"dream"|sleeper/);
  });

  it('leaves other boards as they were', () => {
    const t = begin('classic');
    go(t, (s) => s.kind !== 'night');
    expect(t.stage.kind).toBe('signup');
  });
});
