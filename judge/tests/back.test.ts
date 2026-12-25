import { describe, expect, it } from 'vitest';
import type { Stage } from '../shared/protocol.ts';
import { momentOf } from '../worker/game.ts';
import { once } from '../worker/room-state.ts';
import { act, Table } from './table.ts';

const back = (t: Table, token = 't1') => t.view(token).game!.back;
const step = (t: Table) => (t.s.game!.endsAt === null ? t.do('t1', { type: 'next' }) : t.wait());
function until(t: Table, kind: Stage['kind']) {
  for (let i = 0; t.stage.kind !== kind; i++) {
    expect(i, `never got to ${kind}`).toBeLessThan(80);
    step(t);
  }
}
/** The first vote to exile, with nobody running for sheriff. Nobody attacks, so everyone is there. */
function atVote(seed = 7) {
  const t = Table.start('classic', 12, seed);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  until(t, 'exileVote');
  return t;
}
const allVote = (t: Table, target: number) => {
  for (const x of t.tokens) if (t.seat(x) !== target) t.do(x, { type: 'vote', target });
  t.wait();
};

describe('going back a step', () => {
  it('undoes an exile: the vote starts again without the old votes', () => {
    const t = atVote();
    const target = t.seat(t.who('villager'));
    const { state, record } = t.s.game!;
    allVote(t, target);
    expect(t.view('t1').game!.seats[target - 1]!.out).toBe('exile');
    expect(back(t)).toBe('exileVote');

    t.do('t1', { type: 'goBack' });
    expect(t.stage.kind).toBe('exileVote');
    expect(t.s.game!.state).toEqual(state);
    expect(t.s.game!.endsAt).toBeGreaterThan(t.now);
    const view = t.view('t2').game!;
    expect(view.seats[target - 1]!.out).toBeNull();
    expect(view.votes).toEqual([]);
    expect(view.me!.day!.vote).toBeUndefined();
    expect(view.record).toEqual([...record!, { day: 1, back: 'exileVote' }]);

    const other = t.seat(t.who('seer'));
    allVote(t, other);
    expect(t.view('t1').game!.seats[other - 1]!.out).toBe('exile');
    expect(t.view('t1').game!.seats[target - 1]!.out).toBeNull();
  });

  it('goes back several steps, one at a time, and keeps a note of each', () => {
    const t = atVote();
    expect(back(t)).toBe('speech');
    t.do('t1', { type: 'goBack' });
    expect(t.stage.kind).toBe('speech');
    expect(back(t)).toBe('signup');
    t.do('t1', { type: 'goBack' });
    expect(t.stage.kind).toBe('signup');
    expect(back(t)).toBeNull();
    expect(t.view('t3').game!.record.filter((e) => 'back' in e)).toEqual([{ day: 1, back: 'speech' }, { day: 1, back: 'signup' }]);
    expect(() => t.do('t1', { type: 'goBack' })).toThrow('notNow');
    until(t, 'exileVote');
  });

  it('is only for the host, by day, and never past a night or the result', () => {
    const t = atVote();
    expect(() => t.do('t2', { type: 'goBack' })).toThrow('notHost');
    for (let i = 0; t.stage.kind !== 'over'; i++) {
      expect(i).toBeLessThan(400);
      if (t.stage.kind === 'night') {
        expect(back(t)).toBeNull();
        expect(t.s.game!.back).toBeUndefined();
        expect(() => t.do('t1', { type: 'goBack' })).toThrow('notNow');
      } else {
        // Whatever can be started again belongs to this day.
        const { day } = t.stage as { day: number };
        for (const b of t.s.game!.back ?? []) expect((b.stage as { day: number }).day).toBe(day);
      }
      if (t.stage.kind === 'night' && t.stage.part === 'act') for (const x of t.tokens) {
        const kill = t.turn(x)?.skills.find((k) => k.skill === 'wolfVote');
        const prey = kill && t.view(x).game!.seats.find((s) => !s.out && kill.seats.includes(s.seat) && t.s.game!.state.players[s.seat - 1]!.role === 'villager');
        if (prey) t.do(x, { type: 'move', skill: 'wolfVote', targets: [prey.seat] });
      }
      step(t);
    }
    expect(back(t)).toBeNull();
    expect(() => t.do('t1', { type: 'goBack' })).toThrow('notNow');
  });

  it('ignores what was sent for the first time around', () => {
    const t = atVote();
    const old = momentOf(t.s.game);
    allVote(t, 5);
    t.do('t1', { type: 'goBack' });
    expect(() => once(t.s, { id: 'x', at: old }, () => act(t.s, 't2', { type: 'vote', target: 5 }, t.now))).toThrow('tooLate');
  });

  it('tells nobody a secret, and stays small enough to be stored', () => {
    const t = atVote();
    allVote(t, 5);
    for (const x of [...t.tokens, 'screen']) expect(JSON.stringify(t.view(x))).not.toMatch(/"seed"|"state"|"hands"/);
    // One stored value may be 2 MB.
    expect(JSON.stringify(t.s).length).toBeLessThan(500_000);
  });
});
