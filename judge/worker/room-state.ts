import { findBoard } from '../shared/boards.ts';
import { NAME_MAX, type ErrorCode, type RoomView } from '../shared/protocol.ts';

export interface Member {
  kind: 'host' | 'player' | 'screen';
  name: string;
  seat: number | null;
}

/** Stays on the server. Browsers only ever get `viewFor`. */
export interface RoomState {
  code: string;
  password: string;
  board: string;
  /** Keyed by the member's secret token. */
  members: Record<string, Member>;
}

export type RoomAction =
  | { type: 'sit'; seat: number }
  | { type: 'stand' }
  | { type: 'leave' }
  | { type: 'clearSeat'; seat: number }
  | { type: 'setBoard'; board: string };

export class RoomError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}

/** Enough for 18 players plus spectating screens and people who rejoin on a new phone. */
const MEMBER_LIMIT = 40;

export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') throw new RoomError('badName');
  const name = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!name || [...name].length > NAME_MAX) throw new RoomError('badName');
  return name;
}

const boardOf = (id: unknown) => {
  const board = findBoard(id);
  if (!board) throw new RoomError('badRequest');
  return board;
};

export function newRoom(code: string, password: string, board: unknown, token: string, hostName: unknown): RoomState {
  const host: Member = { kind: 'host', name: cleanName(hostName), seat: null };
  return { code, password, board: boardOf(board).id, members: { [token]: host } };
}

export function addMember(s: RoomState, token: string, kind: 'player' | 'screen', name: unknown): RoomState {
  if (Object.keys(s.members).length >= MEMBER_LIMIT) throw new RoomError('roomFull');
  const member: Member = { kind, name: kind === 'screen' ? '' : cleanName(name), seat: null };
  return { ...s, members: { ...s.members, [token]: member } };
}

export function applyAction(s: RoomState, token: string, a: RoomAction): RoomState {
  const me = memberOf(s, token);
  const setSeat = (seat: number | null) => ({ ...s, members: { ...s.members, [token]: { ...me, seat } } });

  switch (a.type) {
    case 'sit': {
      if (me.kind === 'screen') throw new RoomError('badRequest');
      if (!Number.isInteger(a.seat) || a.seat < 1 || a.seat > boardOf(s.board).players) throw new RoomError('badRequest');
      if (me.seat !== a.seat && Object.values(s.members).some((m) => m.seat === a.seat)) throw new RoomError('seatTaken');
      return setSeat(a.seat);
    }
    case 'stand':
      return setSeat(null);
    case 'leave': {
      if (me.kind === 'host') throw new RoomError('badRequest');
      const { [token]: _gone, ...members } = s.members;
      return { ...s, members };
    }
    case 'clearSeat':
      requireHost(me);
      return unseat(s, (seat) => seat === a.seat);
    case 'setBoard': {
      requireHost(me);
      const board = boardOf(a.board);
      return { ...unseat(s, (seat) => seat > board.players), board: board.id };
    }
  }
}

export function memberOf(s: RoomState, token: string): Member {
  if (!Object.hasOwn(s.members, token)) throw new RoomError('signedOut');
  return s.members[token]!;
}

export function requireHost(m: Member) {
  if (m.kind !== 'host') throw new RoomError('notHost');
}

export function viewFor(s: RoomState, token: string, online: ReadonlySet<string>): RoomView {
  const bySeat = new Map(Object.entries(s.members).map(([t, m]) => [m.seat, { name: m.name, online: online.has(t) }]));
  return {
    code: s.code,
    password: s.password,
    board: s.board,
    seats: Array.from({ length: boardOf(s.board).players }, (_, i) => {
      const who = bySeat.get(i + 1);
      return { seat: i + 1, name: who?.name ?? null, online: who?.online ?? false };
    }),
    me: { ...memberOf(s, token) },
  };
}

function unseat(s: RoomState, match: (seat: number) => boolean): RoomState {
  const members = Object.fromEntries(
    Object.entries(s.members).map(([t, m]) => [t, m.seat !== null && match(m.seat) ? { ...m, seat: null } : m]),
  );
  return { ...s, members };
}
