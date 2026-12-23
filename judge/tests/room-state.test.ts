import { describe, expect, it } from 'vitest';
import { boards, roles } from '../shared/boards.ts';
import { addMember, applyAction, newRoom, viewFor, type RoomState } from '../worker/room-state.ts';

const room = () => addMember(addMember(newRoom('4821', '375', 'classic-12', 'H', '房主'), 'A', 'player', '小满'), 'S', 'screen', null);
const sit = (s: RoomState, token: string, seat: number) => applyAction(s, token, { type: 'sit', seat });

describe('boards', () => {
  it.each(boards)('$id: roles add up and all are known', (b) => {
    expect(Object.values(b.roles).reduce((a, n) => a + n)).toBe(b.players);
    for (const id of Object.keys(b.roles)) expect(roles).toHaveProperty(id);
  });
});

describe('seats', () => {
  it('moves a player to the new seat', () => {
    const s = sit(sit(room(), 'A', 3), 'A', 5);
    const { seats } = viewFor(s, 'A', new Set(['A']));
    expect(seats[2]!.name).toBeNull();
    expect(seats[4]).toEqual({ seat: 5, name: '小满', online: true });
  });
  it('refuses a taken seat', () => {
    expect(() => sit(sit(room(), 'A', 3), 'H', 3)).toThrow('seatTaken');
  });
  it.each([0, 13, 1.5, NaN])('refuses seat %s', (seat) => {
    expect(() => sit(room(), 'A', seat)).toThrow('badRequest');
  });
  it('refuses the big screen', () => {
    expect(() => sit(room(), 'S', 1)).toThrow('badRequest');
  });
  it('frees the seat when a player leaves', () => {
    const s = applyAction(sit(room(), 'A', 3), 'A', { type: 'leave' });
    expect(viewFor(s, 'H', new Set()).seats[2]!.name).toBeNull();
    expect(() => sit(s, 'A', 3)).toThrow('signedOut');
  });
});

describe('host', () => {
  it('can clear a seat, others cannot', () => {
    const s = sit(sit(room(), 'A', 3), 'H', 1);
    expect(viewFor(applyAction(s, 'H', { type: 'clearSeat', seat: 3 }), 'A', new Set()).me.seat).toBeNull();
    expect(() => applyAction(s, 'A', { type: 'clearSeat', seat: 1 })).toThrow('notHost');
    expect(() => applyAction(s, 'A', { type: 'setBoard', board: 'mirror-girl' })).toThrow('notHost');
  });
  it('changing the board keeps seats and refuses unknown boards', () => {
    const s = applyAction(sit(room(), 'A', 3), 'H', { type: 'setBoard', board: 'mirror-girl' });
    expect(s.board).toBe('mirror-girl');
    expect(s.members.A!.seat).toBe(3);
    expect(() => applyAction(s, 'H', { type: 'setBoard', board: 'nope' })).toThrow('badRequest');
  });
});

describe('names and tokens', () => {
  it.each(['', '   ', '一二三四五六七八九十一', 5, null])('refuses name %j', (name) => {
    expect(() => addMember(room(), 'B', 'player', name)).toThrow('badName');
  });
  it('strips control characters', () => {
    expect(addMember(room(), 'B', 'player', ' 小\u202E\n满 ').members.B!.name).toBe('小 满');
  });
  it('never sends anyone a token', () => {
    const s = addMember(newRoom('4821', '375', 'classic-12', 'secret-host', '房主'), 'secret-a', 'player', '小满');
    for (const t of Object.keys(s.members)) expect(JSON.stringify(viewFor(s, t, new Set()))).not.toContain('secret');
  });
  it.each(['toString', '__proto__', 'nope'])('refuses token %s', (token) => {
    expect(() => sit(room(), token, 1)).toThrow('signedOut');
  });
});
