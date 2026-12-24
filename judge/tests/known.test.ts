import { describe, expect, it } from 'vitest';
import { roles } from '../shared/boards.ts';
import type { Stage } from '../shared/protocol.ts';
import { GOOD, guessLook, knownTo, shortNames } from '../src/known.ts';
import { Table } from './table.ts';

function until(t: Table, done: (s: Stage) => boolean) {
  for (let i = 0; !done(t.stage); i++) {
    expect(i, 'never got there').toBeLessThan(60);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
}
const known = (t: Table, token: string) => {
  const all = knownTo(t.view(token).game!, t.seat(token), 'zh');
  return Object.fromEntries(Object.entries(all).map(([seat, k]) => [seat, k.role]));
};

describe('who a player is, on top of a seat', () => {
  it('has a short name for every role, and no two the same', () => {
    for (const lang of ['zh', 'en'] as const) {
      expect(Object.keys(roles).filter((r) => !shortNames[r])).toEqual([]);
      const names = [...Object.keys(roles), GOOD].map((r) => shortNames[r]![lang]);
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('shows the pack to the pack, a check to the Seer, and to others only themselves', () => {
    const t = Table.start('beauty', 12, 7);
    const cast = Object.fromEntries(t.tokens.map((x) => [x, t.roleOf(x)]));
    const wolves = t.tokens.filter((x) => roles[cast[x]!]!.camp === 'wolf');
    const seer = t.tokens.find((x) => cast[x] === 'seer')!;
    for (const x of t.tokens) t.do(x, { type: 'ready' });
    until(t, (s) => s.kind === 'night' && s.part === 'act' && s.step === 'seer');
    t.do(seer, { type: 'move', skill: 'check', targets: [t.seat(wolves[0]!)] });
    until(t, (s) => s.kind === 'signup');

    for (const x of t.tokens) {
      const own = { [t.seat(x)]: cast[x]! };
      const pack = Object.fromEntries(wolves.map((w) => [t.seat(w), cast[w]!]));
      expect(known(t, x), cast[x]).toEqual(wolves.includes(x) ? pack : x === seer ? { ...own, [t.seat(wolves[0]!)]: 'wolf' } : own);
    }
  });

  it('is not repeated as a guess', () => {
    const wolf = { role: 'wolf', text: '狼人', full: '狼人', side: 'wolf' as const };
    expect(guessLook('wolf', wolf, 'zh')).toEqual({});
    expect(guessLook('seer', wolf, 'zh')).toEqual({ guess: { text: '预言家', short: '预', side: 'good' } });
  });
});

describe('the record of a vote', () => {
  it('keeps the scores, and who was sheriff then', () => {
    const t = Table.start('beauty', 12, 7);
    for (const x of t.tokens) t.do(x, { type: 'ready' });
    until(t, (s) => s.kind === 'signup');
    for (const x of ['t1', 't2']) t.do(x, { type: 'signup', join: true });
    until(t, (s) => s.kind === 'sheriffVote');
    const { voters } = t.stage as Extract<Stage, { kind: 'sheriffVote' }>;
    for (const v of voters) t.do(`t${v}`, { type: 'vote', target: 1 });
    until(t, (s) => s.kind === 'exileVote' || s.kind === 'over');
    const stage = t.stage as Extract<Stage, { kind: 'exileVote' }>;
    for (const v of stage.voters) t.do(`t${v}`, { type: 'vote', target: v === 1 ? 2 : null });
    t.wait();
    const [first, second] = t.view('screen').game!.votes;
    expect(first).toMatchObject({ type: 'sheriffVote', sheriff: null, rows: [{ target: 1, voters, score: voters.length }] });
    expect(second).toMatchObject({ type: 'exileVote', sheriff: 1, rows: [{ target: 2, voters: [1], score: 1.5 }] });
  });
});
