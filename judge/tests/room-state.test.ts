import { describe, expect, it } from 'vitest';
import { boards, roles } from '../shared/boards.ts';
import { act, seen } from './table.ts';
import { addMember, newRoom, viewFor, type RoomState } from '../worker/room-state.ts';
import { newTestRoom } from '../worker/test-room.ts';

const room = () => addMember(addMember(newRoom('4821', '375', 'classic', 'H', '房主', 'a1'), 'A', 'player', '小满', 'a2'), 'S', 'screen');
const sit = (s: RoomState, token: string, seat: number) => act(s, token, { type: 'sit', seat });

describe('boards', () => {
  it.each(boards)('$id: roles add up and all are known', (b) => {
    expect(Object.values(b.roles).reduce((a, n) => a + n)).toBe(b.players * b.cardsEach + (b.buries?.length ?? 0));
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

describe('random faces', () => {
  it('differ between people, and stay the same for someone who joins again', () => {
    const s = addMember(addMember(room(), 'B', 'player', '小明', 'a2'), 'C', 'player', '小满', 'a2');
    const face = (token: string) => viewFor(s, token, seen()).me.avatar;
    expect(face('B')).not.toBe('a2');
    expect(face('C')).toBe('a2');
  });
});

describe('watching', () => {
  const watching = (s: RoomState, token: string) => viewFor(s, token, seen()).me.watching;
  const full = () => {
    let s = sit(room(), 'H', 1);
    for (let n = 2; n <= 12; n++) s = sit(addMember(s, `p${n}`, 'player', `玩家${n}`, 'a'), `p${n}`, n);
    return s;
  };
  it('someone who stands up watches until they sit down again', () => {
    expect(watching(room(), 'A')).toBe(false);
    const up = act(sit(room(), 'A', 3), 'A', { type: 'stand' });
    expect(watching(up, 'A')).toBe(true);
    expect(watching(sit(up, 'A', 4), 'A')).toBe(false);
    expect(watching(act(sit(room(), 'A', 3), 'H', { type: 'clearSeat', seat: 3 }), 'A')).toBe(true);
  });
  it('someone who comes to a full table or a running game watches, the players do not', () => {
    const s = addMember(full(), 'L', 'player', '来晚了', 'a');
    expect(watching(s, 'L')).toBe(true);
    expect(watching(act(s, 'p2', { type: 'stand' }), 'L')).toBe(false);
    const on = addMember(act(s, 'H', { type: 'start' }), 'M', 'player', '更晚', 'a');
    expect(['L', 'M', 'H', 'p2', 'S'].map((t) => watching(on, t))).toEqual([true, true, false, false, false]);
    expect(viewFor(on, 'M', seen()).game!.me).toBeNull();
    expect(() => act(on, 'M', { type: 'sit', seat: 2 })).toThrow('gameOn');
  });
});

describe('host', () => {
  it('can clear a seat, others cannot', () => {
    const s = sit(sit(room(), 'A', 3), 'H', 1);
    expect(viewFor(act(s, 'H', { type: 'clearSeat', seat: 3 }), 'A', seen()).me.seat).toBeNull();
    expect(() => act(s, 'A', { type: 'clearSeat', seat: 1 })).toThrow('notHost');
    expect(() => act(s, 'A', { type: 'setBoard', board: 'mirror' })).toThrow('notHost');
  });
  it('someone moved out of a seat has to wait 20 seconds, also after joining again', () => {
    const seated = sit(sit(room(), 'A', 3), 'H', 1);
    const s = act(seated, 'H', { type: 'clearSeat', seat: 3 }, 1000);
    const sitAt = (r: RoomState, token: string, now: number) => act(r, token, { type: 'sit', seat: 3 }, now);
    expect(viewFor(s, 'A', seen()).me.benched).toBe(21_000);
    expect(() => sitAt(s, 'A', 20_999)).toThrow('benched');
    expect(viewFor(sitAt(s, 'A', 21_000), 'A', seen()).me.seat).toBe(3);

    const same = addMember(s, 'B', 'player', '小满', 'a2');
    expect(viewFor(sitAt(same, 'B', 2000), 'B', seen()).me.seat).toBe(3);
    const back = addMember(act(s, 'A', { type: 'leave' }, 2000), 'B', 'player', '小满', 'a2');
    expect(() => sitAt(back, 'B', 3000)).toThrow('benched');
    expect(viewFor(sitAt(back, 'B', 21_000), 'B', seen()).me.seat).toBe(3);
  });
  it('knows someone who joins again under another name by their account', () => {
    const joined = sit(addMember(room(), 'B', 'player', '阿木', 'a3', 7), 'B', 4);
    const left = act(act(joined, 'H', { type: 'clearSeat', seat: 4 }), 'B', { type: 'leave' });
    const back = addMember(left, 'C', 'player', '别人', 'a3', 7);
    expect(() => sit(back, 'C', 4)).toThrow('benched');
  });
  it('moves itself out without waiting, and sends a simulated player away', () => {
    const own = act(sit(room(), 'H', 1), 'H', { type: 'clearSeat', seat: 1 });
    expect(viewFor(sit(own, 'H', 2), 'H', seen()).me.seat).toBe(2);
    const s = room();
    const bot = { kind: 'player', name: 'Bot 5', avatar: 'bot-5', seat: 5, bot: true } as const;
    const gone = act({ ...s, members: { ...s.members, 'bot-5': bot } }, 'H', { type: 'clearSeat', seat: 5 });
    expect(gone.members).toEqual(s.members);
    expect(viewFor(sit(gone, 'A', 5), 'A', seen()).me.seat).toBe(5);
  });
  it('changing the board keeps seats and refuses unknown boards', () => {
    const s = act(sit(room(), 'A', 3), 'H', { type: 'setBoard', board: 'mirror' });
    expect(s.board).toBe('mirror');
    expect(s.members.A!.seat).toBe(3);
    expect(() => act(s, 'H', { type: 'setBoard', board: 'nope' })).toThrow('badRequest');
  });
});

describe('names and tokens', () => {
  it('names someone without a name after the seat', () => {
    const s = addMember(room(), 'B', 'player', ' ', 'a2', undefined, undefined, 'zh');
    const name = (r: RoomState) => viewFor(r, 'B', seen()).me.name;
    expect(name(s)).toBe('玩家');
    expect(name(sit(s, 'B', 3))).toBe('玩家3');
    expect(name(sit(sit(s, 'B', 3), 'B', 5))).toBe('玩家5');
    expect(name(act(sit(s, 'B', 3), 'B', { type: 'stand' }))).toBe('玩家');
    const host = newTestRoom('4821', '375', 'classic', 'H', '', 'a1', undefined, 'en');
    expect(host.members.H!.name).toBe('Player 1');
  });
  it('does not take one person without a name for another', () => {
    const joined = addMember(addMember(room(), 'B', 'player', '', 'a5', undefined, undefined, 'zh'), 'C', 'player', '', 'a5', undefined, undefined, 'zh');
    expect(joined.members.C!.avatar).not.toBe(joined.members.B!.avatar);
    const out = act(act(sit(joined, 'B', 3), 'H', { type: 'clearSeat', seat: 3 }), 'B', { type: 'leave' });
    expect(viewFor(sit(out, 'C', 3), 'C', seen()).me).toMatchObject({ name: '玩家3', benched: null });
  });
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

describe('host actions from other devices', () => {
  it.each([
    { type: 'setSeconds', step: 'wolves', seconds: 20 },
    { type: 'start' },
    { type: 'endGame' },
  ] as const)('rejects $type without changing the room', (action) => {
    const s = sit(addMember(room(), 'W', 'player', 'W', 'a3'), 'A', 1);
    const before = structuredClone(s);
    for (const viewer of ['A', 'W', 'S']) {
      expect(() => act(s, viewer, action)).toThrow('notHost');
      expect(s).toEqual(before);
    }
  });
});
