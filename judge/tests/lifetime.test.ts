import { describe, expect, it } from 'vitest';
import { closesAt, stamp } from '../worker/lifetime.ts';
import { newRoom, type RoomState } from '../worker/room-state.ts';
import { Table } from './table.ts';

const MINUTE = 60_000;
const room = () => newRoom('4821', '375', 'classic', 'H', '房主', 'a1');

describe('how long a room stays open', () => {
  it('closes a room without a game three hours after it opened, whatever people do in it', () => {
    let s = stamp(null, room(), 1_000);
    s = stamp(s, { ...s, board: 'detective' }, 170 * MINUTE);
    expect(closesAt(s)).toBe(1_000 + 180 * MINUTE);
  });

  it('lets a game finish, then leaves ten minutes for the result', () => {
    const t = Table.start('classic', 12, 7);
    let s: RoomState = stamp(null, t.s, 0);
    const save = (next: RoomState, now: number) => { s = stamp(s, next, now); };
    for (const x of t.tokens) t.do(x, { type: 'ready' });
    save(t.s, 175 * MINUTE);
    expect(closesAt(s)).toBe(235 * MINUTE);
    t.wait();
    save(t.s, 179 * MINUTE);
    expect(closesAt(s)).toBe(239 * MINUTE);

    // Someone tapping without the game going on does not keep the room.
    save({ ...t.s, done: ['x'] }, 200 * MINUTE);
    expect(closesAt(s)).toBe(239 * MINUTE);

    const over = { kind: 'over' } as NonNullable<RoomState['game']>['stage'];
    save({ ...t.s, game: { ...t.s.game!, stage: over } }, 210 * MINUTE);
    expect(closesAt(s)).toBe(220 * MINUTE);
    save({ ...s, game: null }, 211 * MINUTE);
    expect(closesAt(s)).toBe(180 * MINUTE);
  });

  it('takes back the number of a room that nobody uses', () => {
    const s = stamp(null, room(), 0);
    expect(closesAt(s, 5 * MINUTE)).toBe(20 * MINUTE);
    expect(closesAt(s, 170 * MINUTE)).toBe(180 * MINUTE);
    // During a game everyone's phone may be locked.
    expect(closesAt(stamp(null, Table.start('classic', 12, 7).s, 0), 0)).toBeGreaterThanOrEqual(180 * MINUTE);
  });

  it('gives a room saved before the limit its three hours from now', () => {
    expect(closesAt(stamp(null, room(), 500 * MINUTE))).toBe(680 * MINUTE);
  });
});
