import { describe, expect, it } from 'vitest';
import { boards, roles } from '../shared/boards.ts';
import { act, seen } from './table.ts';
import { addMember, newRoom, viewFor, type RoomState } from '../worker/room-state.ts';

const room = () => addMember(addMember(newRoom('4821', '375', 'classic', 'H', '房主', 'a1'), 'A', 'player', '小满', 'a2'), 'S', 'screen');
const sit = (s: RoomState, token: string, seat: number) => act(s, token, { type: 'sit', seat });

describe('boards', () => {
  it.each(boards)('$id: roles add up and all are known', (b) => {
    expect(Object.values(b.roles).reduce((a, n) => a + n)).toBe(b.players * b.cardsEach);
    for (const id of Object.keys(b.roles)) expect(roles).toHaveProperty(id);
  });
});

describe('seats', () => {
  it('moves a player to the new seat', () => {
    const s = sit(sit(room(), 'A', 3), 'A', 5);
    const { seats } = viewFor(s, 'A', seen('A'));
    expect(seats[2]!.name).toBeNull();
    expect(seats[4]).toEqual({ seat: 5, name: '小满', avatar: 'a2', online: true });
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
    const s = act(sit(room(), 'A', 3), 'A', { type: 'leave' });
    expect(viewFor(s, 'H', seen()).seats[2]!.name).toBeNull();
    expect(() => sit(s, 'A', 3)).toThrow('signedOut');
  });
});

describe('host', () => {
  it('can clear a seat, others cannot', () => {
    const s = sit(sit(room(), 'A', 3), 'H', 1);
    expect(viewFor(act(s, 'H', { type: 'clearSeat', seat: 3 }), 'A', seen()).me.seat).toBeNull();
    expect(() => act(s, 'A', { type: 'clearSeat', seat: 1 })).toThrow('notHost');
    expect(() => act(s, 'A', { type: 'setBoard', board: 'mirror' })).toThrow('notHost');
  });
  it('changing the board keeps seats and refuses unknown boards', () => {
    const s = act(sit(room(), 'A', 3), 'H', { type: 'setBoard', board: 'mirror' });
    expect(s.board).toBe('mirror');
    expect(s.members.A!.seat).toBe(3);
    expect(() => act(s, 'H', { type: 'setBoard', board: 'nope' })).toThrow('badRequest');
  });
});

describe('names and tokens', () => {
  it.each(['', '   ', '一二三四五六七八九十一', 5, null])('refuses name %j', (name) => {
    expect(() => addMember(room(), 'B', 'player', name, 'a2')).toThrow('badName');
  });
  it.each(['', 'a b', '<svg>', 'x'.repeat(21), 5, undefined])('refuses avatar %j', (avatar) => {
    expect(() => addMember(room(), 'B', 'player', '小满', avatar)).toThrow('badRequest');
  });
  it('strips control characters', () => {
    expect(addMember(room(), 'B', 'player', ' 小\u202E\n满 ', 'a2').members.B!.name).toBe('小 满');
  });
  it('never sends anyone a token', () => {
    const s = addMember(newRoom('4821', '375', 'classic', 'secret-host', '房主', 'a1'), 'secret-a', 'player', '小满', 'a2');
    for (const t of Object.keys(s.members)) expect(JSON.stringify(viewFor(s, t, seen()))).not.toContain('secret');
  });
  it.each(['toString', '__proto__', 'nope'])('refuses token %s', (token) => {
    expect(() => sit(room(), token, 1)).toThrow('signedOut');
  });
});
