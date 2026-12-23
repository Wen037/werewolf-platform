import { describe, expect, it } from 'vitest';
import { roles } from '../shared/boards.ts';
import type { Stage } from '../shared/protocol.ts';
import { migrate, type RoomState } from '../worker/room-state.ts';
import { Table } from './table.ts';

/** Seat numbers by role, for the deal with this seed. */
function morning({ kill = 'villager', poison, signup = [] as string[], seed = 7 }: { kill?: string; poison?: string; signup?: string[]; seed?: number } = {}) {
  const t = Table.start('classic', 12, seed);
  for (const token of t.tokens) t.do(token, { type: 'ready' });
  const victim = t.who(kill);
  const cast = Object.fromEntries(t.tokens.map((x) => [x, t.roleOf(x)]));
  t.waitFor('wolves');
  for (const x of t.tokens) if (t.turn(x)) t.do(x, { type: 'move', skill: 'wolfVote', targets: [t.seat(victim)] });
  t.waitFor('witch');
  if (poison) t.do(t.who('witch'), { type: 'move', skill: 'poison', targets: [t.seat(t.who(poison))] });
  while (t.stage.kind === 'night') t.wait();
  expect(t.stage).toEqual({ kind: 'signup', day: 1 });
  for (const x of signup) t.do(x, { type: 'signup', join: true });
  const wolves = t.tokens.filter((x) => roles[cast[x]!]!.camp === 'wolf');
  return { t, victim, cast, wolves, rest: t.tokens.filter((x) => x !== victim && !wolves.includes(x)) };
}
/** Goes on until this stage, ending the talk as the host would. */
function until(t: Table, kind: Stage['kind']) {
  for (let i = 0; t.stage.kind !== kind; i++) {
    expect(i, `never got to ${kind}`).toBeLessThan(50);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
}
const day = (t: Table, token: string) => t.view(token).game!.me!.day!;
const news = (t: Table) => (t.stage as Extract<Stage, { kind: 'news' }>).events;

describe('the election', () => {
  it('says nothing about the night, not even to the one who died', () => {
    const { t, victim } = morning();
    const { me, seats } = t.view(victim).game!;
    expect(me!.cards.map((c) => c.role)).toEqual(['villager']);
    expect(seats.every((x) => !x.out && !x.hurt)).toBe(true);
    for (const x of [...t.tokens, 'screen']) expect(JSON.stringify(t.view(x))).not.toMatch(/nightDeaths|wolfVote|causes|unannounced|seed/);
  });

  it('runs with talk and votes, then announces the death, without saying how', () => {
    const { t, victim, rest } = morning({ signup: ['t1', 't2'] });
    t.wait();
    expect(news(t)).toEqual([{ type: 'signup', seats: [1, 2] }]);
    expect(() => t.do('t1', { type: 'withdraw' })).toThrow('notNow');
    t.wait();
    expect(t.stage).toMatchObject({ kind: 'campaign', candidates: [1, 2] });
    expect(t.s.game!.endsAt).toBeNull();
    expect(() => t.do('t3', { type: 'next' })).toThrow('notHost');
    t.do('t1', { type: 'next' });
    expect(t.stage).toMatchObject({ kind: 'sheriffVote', voters: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });
    const before = JSON.stringify(t.view('t4'));
    t.do('t3', { type: 'vote', target: 2 });
    expect(day(t, 't3').vote).toBe(2);
    expect(JSON.stringify(t.view('t4'))).toBe(before);
    expect(() => t.do('t3', { type: 'vote', target: 1 })).toThrow('refused');
    expect(() => t.do('t1', { type: 'vote', target: 2 })).toThrow('refused');
    for (let n = 4; n <= 12; n++) t.do(`t${n}`, { type: 'vote', target: 2 });
    expect(news(t).map((e) => e.type)).toEqual(['sheriffVote', 'sheriffElected', 'nightDeaths']);
    expect(news(t)[2]).toEqual({ type: 'nightDeaths', seats: [t.seat(victim)] });
    expect(t.view(rest[0]!).game).toMatchObject({ sheriff: 2 });
    expect(t.view('screen').game!.seats[t.seat(victim) - 1]).toMatchObject({ out: 'night', role: null });
  });

  it('gives everyone the same exit stage whether or not somebody can shoot', () => {
    const length = (kill: string) => {
      const { t } = morning({ kill });
      until(t, 'exit');
      const { stage, endsAt } = t.s.game!;
      return { stage, time: endsAt! - t.now };
    };
    expect(length('hunter')).toEqual(length('villager'));
  });
});

describe('exit skills', () => {
  it('a hunter who was killed may shoot, and nobody else sees the button', () => {
    const { t, victim, wolves } = morning({ kill: 'hunter' });
    until(t, 'exit');
    expect(day(t, victim).skills).toMatchObject([{ skill: 'shoot', pick: 1 }]);
    for (const x of t.tokens) if (x !== victim) expect(day(t, x).skills).toEqual([]);
    const target = t.seat(wolves[0]!);
    t.do(victim, { type: 'move', skill: 'shoot', targets: [target] });
    expect(news(t)).toEqual([{ type: 'shoot', by: t.seat(victim), target }]);
    t.wait();
    expect(t.stage.kind).toBe('exit');
    expect(t.view('screen').game!.seats[target - 1]!.out).toBe('shot');
  });
  it('the hunter learns at night whether the gun works, and nobody else sees it', () => {
    const t = Table.start('classic', 12, 7);
    for (const token of t.tokens) t.do(token, { type: 'ready' });
    const hunter = t.who('hunter');
    t.waitFor('witch');
    t.do(t.who('witch'), { type: 'move', skill: 'poison', targets: [t.seat(hunter)] });
    t.waitFor('hunter');
    expect(t.turn(hunter)).toMatchObject({ canShoot: false, skills: [] });
    for (const x of t.tokens) if (x !== hunter) expect(t.turn(x)).toBeNull();
  });
});

describe('the talk and the exile', () => {
  it('exiles the player with most votes, who has last words, and then night 2 begins', () => {
    const { t, wolves } = morning();
    until(t, 'exileVote');
    const target = t.seat(wolves[0]!);
    for (const x of t.tokens) if ((t.stage as { voters?: number[] }).voters?.includes(t.seat(x))) t.do(x, { type: 'vote', target });
    expect(news(t).map((e) => e.type)).toEqual(['exileVote', 'exiled']);
    t.wait();
    expect(t.stage.kind).toBe('exit');
    t.wait();
    expect(t.stage).toEqual({ kind: 'lastWords', day: 1, seat: target });
    t.do('t1', { type: 'next' });
    expect(t.stage).toEqual({ kind: 'night', night: 2, part: 'fall' });
    expect(() => t.do('t1', { type: 'next' })).toThrow('notNow');
  });
  it('goes straight to the night when a wolf blows up', () => {
    const { t, wolves, rest } = morning();
    until(t, 'speech');
    expect(day(t, wolves[0]!).skills).toMatchObject([{ skill: 'selfDestruct', pick: 0 }]);
    expect(day(t, rest[0]!).skills).toEqual([]);
    expect(() => t.do(rest[0]!, { type: 'move', skill: 'selfDestruct', targets: [] })).toThrow('refused');
    t.do(wolves[0]!, { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(news(t)).toEqual([{ type: 'selfDestruct', seat: t.seat(wolves[0]!) }]);
    until(t, 'night');
    expect(t.stage).toMatchObject({ night: 2 });
  });
  it('lets the host end the game by day', () => {
    const { t } = morning();
    t.do('t1', { type: 'endGame' });
    expect(t.view('t2').game).toBeNull();
  });
});

describe('the end', () => {
  it('shows every role and score only once the game is over', () => {
    const { t, wolves } = morning();
    for (const w of wolves) {
      until(t, 'exileVote');
      const target = t.seat(w);
      for (const x of t.tokens) if ((t.stage as { voters?: number[] }).voters?.includes(t.seat(x))) t.do(x, { type: 'vote', target });
      expect(JSON.stringify(t.view('screen'))).not.toContain('"roles"');
      if (w !== wolves.at(-1)) until(t, 'night');
    }
    until(t, 'over');
    expect(t.stage).toMatchObject({ kind: 'over', winner: 'good' });
    const { players, mvp } = t.stage as Extract<Stage, { kind: 'over' }>;
    expect(players).toHaveLength(12);
    expect(mvp.length).toBeGreaterThan(0);
    t.do('t1', { type: 'endGame' });
    expect(t.view('t1').game).toBeNull();
  });
});

describe('rooms saved by an older version', () => {
  it('keep their people but not the game', () => {
    const { t } = morning();
    const moved = migrate({ ...t.s, version: 3 })!;
    expect(moved).toMatchObject({ game: null, members: t.s.members });
    expect(migrate({ ...t.s, version: 2 } as RoomState)).toBeNull();
  });
});

describe('two Seers', () => {
  it('wake one after the other, and only each of them knows their turn', () => {
    const t = Table.start('lampSeer', 12, 5);
    const seers = t.tokens.filter((x) => t.roleOf(x) === 'seer');
    expect(seers).toHaveLength(2);
    const order = (x: string) => t.view(x).game!.me!.order;
    expect(seers.map(order).sort()).toEqual([1, 2]);
    for (const x of t.tokens) if (!seers.includes(x)) expect(order(x)).toBeNull();
    t.do('t1', { type: 'nightfall' });
    for (const n of [1, 2]) {
      t.waitFor(`seer${n}`);
      expect(t.tokens.filter((x) => t.turn(x)).map(order)).toEqual([n]);
    }
    for (const x of [...t.tokens, 'screen']) expect(JSON.stringify(t.view(x).game)).not.toContain('lampSeer');
  });
});

describe('a shooter who cannot shoot', () => {
  const at = (t: Table) => { until(t, 'exit'); return t; };
  it('is told why once out, and nobody else is told', () => {
    const { t, cast } = morning({ poison: 'hunter' });
    const hunter = t.tokens.find((x) => cast[x] === 'hunter')!;
    while (t.stage.kind !== 'exit') {
      for (const x of [...t.tokens, 'screen']) expect(JSON.stringify(t.view(x))).not.toContain('"blocked"');
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    expect(day(t, hunter)).toMatchObject({ skills: [], blocked: ['poison'] });
    for (const x of [...t.tokens, 'screen']) if (x !== hunter) expect(JSON.stringify(t.view(x))).not.toContain('"blocked"');
  });
  it('is not told anything when shooting is possible', () => {
    const { t, victim } = morning({ kill: 'hunter' });
    at(t);
    expect(day(t, victim).skills.map((k) => k.skill)).toEqual(['shoot']);
    expect(day(t, victim).blocked).toBeUndefined();
  });
});
