import { describe, expect, it } from 'vitest';
import type { PublicEvent, RecordEntry } from '../shared/protocol.ts';
import { Table } from './table.ts';

const recordOf = (t: Table, token = 'screen') => t.view(token).game!.record;
const what = (e: RecordEntry) => ('event' in e ? e.event.type : 'order' in e ? 'order' : 'tied');

/** Lets a table play by itself: some run for sheriff, one withdraws, and everyone votes for the first name. `look` runs after every step. */
function play(board: string, seed: number, look: (t: Table) => void) {
  const t = Table.start(board, 12, seed);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  const attempt = (f: () => void) => { try { f(); } catch { /* Not allowed for this player. */ } };
  for (let i = 0; i < 400 && t.stage.kind !== 'over'; i++) {
    const { stage } = t;
    if (stage.kind === 'night') {
      for (const x of t.tokens) {
        for (const k of t.turn(x)?.skills ?? []) attempt(() => t.do(x, { type: k.confirm || k.team ? 'move' : 'choose', skill: k.skill, targets: k.seats.slice(i % 3, (i % 3) + k.pick), choice: k.choices[0] }));
      }
    }
    if (stage.kind === 'signup') for (const x of t.tokens.slice(0, 5)) attempt(() => t.do(x, { type: 'signup', join: true }));
    if (stage.kind === 'campaign' && !stage.withdrawn.length) attempt(() => t.do(`t${stage.candidates[0]}`, { type: 'withdraw' }));
    look(t);
    if (t.stage !== stage && t.stage.kind !== stage.kind) continue;
    if (stage.kind === 'sheriffVote' || stage.kind === 'exileVote') for (const x of stage.voters) attempt(() => t.do(`t${x}`, { type: 'vote', target: stage.candidates[x % 2 ? 0 : stage.candidates.length - 1]! }));
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
  look(t);
  return t;
}

describe('the public record', () => {
  it('tells everyone the same, and only what has been announced', () => {
    for (const [board, seed] of [['classic', 3], ['classic', 8], ['beauty', 5], ['classic', 21]] as const) {
      const told: PublicEvent[] = [];
      let length = 0;
      const t = play(board, seed, (now) => {
        const { stage } = now;
        const record = recordOf(now);
        for (const x of now.tokens) expect(recordOf(now, x)).toEqual(record);
        // It only grows, and never during the night.
        expect(record.length).toBeGreaterThanOrEqual(length);
        if (stage.kind === 'night') expect(record.length).toBe(length);
        const added = record.slice(length).flatMap((e) => ('event' in e ? [e.event] : []));
        length = record.length;
        const said = stage.kind === 'news' || stage.kind === 'over' ? stage.events ?? [] : [];
        for (const e of added) {
          if (e.type === 'signup' || e.type === 'withdraw' || (stage.kind === 'over' && 'votes' in e)) continue;
          expect(said).toContainEqual(e);
        }
        told.push(...added);
      });
      expect(t.stage.kind).toBe('over');
      expect(told.some((e) => e.type === 'nightDeaths')).toBe(true);
      expect(JSON.stringify(recordOf(t))).not.toMatch(/check|knife|poison|save|guard|wolfVote|gameOver/);
      const days = recordOf(t).map((e) => e.day);
      expect(days).toEqual(days.toSorted((a, b) => a - b));
    }
  });

  it('has the first day in the order in which it happened', () => {
    const t = Table.start('classic', 12, 7);
    for (const x of t.tokens) t.do(x, { type: 'ready' });
    while (t.stage.kind === 'night') t.wait();
    expect(recordOf(t)).toEqual([]);
    for (const x of ['t1', 't2', 't3']) t.do(x, { type: 'signup', join: true });
    // Who signed up stays secret until time is up.
    expect(recordOf(t)).toEqual([]);
    t.wait();
    expect(recordOf(t).map(what)).toEqual(['signup', 'order']);
    t.do('t2', { type: 'withdraw' });
    expect(recordOf(t).at(-1)).toEqual({ day: 1, event: { type: 'withdraw', seat: 2 } });
    t.do('t1', { type: 'next' });
    t.wait();
    for (let n = 4; n <= 12; n++) t.do(`t${n}`, { type: 'vote', target: 3 });
    expect(recordOf(t)).toHaveLength(3);
    t.wait();
    expect(recordOf(t).map(what)).toEqual(['signup', 'order', 'withdraw', 'sheriffVote', 'sheriffElected', 'nightDeaths']);
    // It is stored with the game, so it survives a restart.
    t.s = JSON.parse(JSON.stringify(t.s)) as Table['s'];
    expect(recordOf(t, 't9')).toHaveLength(6);
  });

  it('is empty for a game that began before there was a record', () => {
    const t = Table.start('classic', 12, 7);
    delete t.s.game!.record;
    expect(recordOf(t)).toEqual([]);
  });
});
