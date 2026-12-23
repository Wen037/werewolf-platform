import { engine, type BoardId } from '../engine/src/index.ts';
import { boards, findBoard, type Board } from '../shared/boards.ts';
import { AVATAR, NAME_MAX, type RoomAction, type RoomView } from '../shared/protocol.ts';
import { daySteps, SECONDS_MAX, SECONDS_MIN, SECONDS_STEP, type DayStep } from '../shared/steps.ts';
import { RoomError } from './errors.ts';
import * as play from './game.ts';

/** Raise this when saved rooms change, and teach `migrate` to read the older ones. */
export const STATE_VERSION = 4;

/** Reads a room saved by an earlier version. A game cannot go on under new code, but the people keep their seats. */
export function migrate(saved: RoomState): RoomState | null {
  if (saved.version === STATE_VERSION) return saved;
  if (saved.version !== 3) return null;
  return { ...saved, version: STATE_VERSION, game: null, ...(saved.test && { test: { taken: [] } }) };
}

export interface Member {
  kind: 'host' | 'player' | 'screen';
  name: string;
  avatar: string;
  seat: number | null;
  /** A simulated player in a test room. */
  bot?: true;
}

/** Stays on the server. Browsers only ever get `viewFor`. */
export interface RoomState {
  version: number;
  code: string;
  password: string;
  board: string;
  /** Seconds the host changed; the rest use the defaults. */
  seconds: play.Seconds;
  /** Keyed by the member's secret token. */
  members: Record<string, Member>;
  game: play.Game | null;
  /** Only in a test room. Set when the room is made and never added later, so a real room cannot become one. */
  test?: {
    /** Seats the tester has looked at in this stage. Simulated play leaves them alone. */
    taken: number[];
  };
}

/** Who is connected, and who has the judge's voice on. */
export interface Presence {
  online: ReadonlySet<string>;
  voice: boolean;
}

/** Things the rules need from outside, so that tests can fix them. */
export interface Outside {
  now: number;
  seed: () => number;
}

/** Enough for 18 players plus spectating screens and people who rejoin on a new phone. */
const MEMBER_LIMIT = 40;

export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') throw new RoomError('badName');
  const name = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!name || [...name].length > NAME_MAX) throw new RoomError('badName');
  return name;
}

function cleanAvatar(raw: unknown): string {
  if (typeof raw !== 'string' || !AVATAR.test(raw)) throw new RoomError('badRequest');
  return raw;
}

function boardOf(id: unknown): Board {
  const board = findBoard(id);
  if (!board) throw new RoomError('badRequest');
  return board;
}

/** The timed stages of each board, the night first. The night order is the same for every deal, so any seed will do. */
const boardSteps = new Map(boards.map((b) => {
  const night: string[] = engine.newGame({ board: b.id as BoardId, seed: 1 }).steps;
  /** Day stages that only some boards have. */
  const only: Partial<Record<DayStep, string>> = { turnCheck: 'awakenedGargoyle', verdict: 'detective' };
  const day = (Object.keys(daySteps) as DayStep[]).filter((id) => !only[id] || b.roles[only[id]]);
  return [b.id, [...night, ...day]];
}));
const stepsOf = (board: string) => boardSteps.get(board)!;

export function newRoom(code: string, password: string, board: unknown, token: string, hostName: unknown, avatar: unknown): RoomState {
  const host: Member = { kind: 'host', name: cleanName(hostName), avatar: cleanAvatar(avatar), seat: null };
  return { version: STATE_VERSION, code, password, board: boardOf(board).id, seconds: {}, members: { [token]: host }, game: null };
}

export function addMember(s: RoomState, token: string, kind: 'player' | 'screen', name?: unknown, avatar?: unknown): RoomState {
  // The host of a test room sees every role, so nobody may join it as a player.
  if (s.test && kind === 'player') throw new RoomError('testRoom');
  if (Object.keys(s.members).length >= MEMBER_LIMIT) throw new RoomError('roomFull');
  const member: Member = kind === 'screen' ? { kind, name: '', avatar: '', seat: null } : { kind, name: cleanName(name), avatar: cleanAvatar(avatar), seat: null };
  return { ...s, members: { ...s.members, [token]: member } };
}

export function applyAction(s: RoomState, token: string, a: RoomAction, { now, seed }: Outside): RoomState {
  const me = memberOf(s, token);
  switch (a.type) {
    case 'sit': {
      lobbyOnly(s);
      if (me.kind === 'screen') throw new RoomError('badRequest');
      if (!Number.isInteger(a.seat) || a.seat < 1 || a.seat > boardOf(s.board).players) throw new RoomError('badRequest');
      if (me.seat !== a.seat && Object.values(s.members).some((m) => m.seat === a.seat)) throw new RoomError('seatTaken');
      return withSeat(s, token, a.seat);
    }
    case 'stand':
      lobbyOnly(s);
      return withSeat(s, token, null);
    case 'leave': {
      if (me.kind === 'host') throw new RoomError('badRequest');
      if (me.seat !== null) lobbyOnly(s);
      const { [token]: _gone, ...members } = s.members;
      return { ...s, members };
    }
    case 'clearSeat':
      requireHost(me);
      lobbyOnly(s);
      return unseat(s, (seat) => seat === a.seat);
    case 'setBoard': {
      requireHost(me);
      lobbyOnly(s);
      const board = boardOf(a.board);
      return { ...unseat(s, (seat) => seat > board.players), board: board.id };
    }
    case 'setSeconds': {
      requireHost(me);
      lobbyOnly(s);
      const valid = a.seconds >= SECONDS_MIN && a.seconds <= SECONDS_MAX && a.seconds % SECONDS_STEP === 0;
      if (!valid || !stepsOf(s.board).includes(a.step)) throw new RoomError('badRequest');
      return { ...s, seconds: { ...s.seconds, [a.step]: a.seconds } };
    }
    case 'start': {
      requireHost(me);
      lobbyOnly(s);
      const seated = Object.values(s.members).filter((m) => m.seat !== null).length;
      if (seated !== boardOf(s.board).players) throw new RoomError('notReady');
      return { ...s, game: play.newGame(s.board, seed()) };
    }
    case 'endGame':
      requireHost(me);
      // At night the host's phone must look like everyone else's, so there is nothing for the host to press.
      if (gameOf(s).stage.kind === 'night') throw new RoomError('notNow');
      return { ...s, game: null };
    case 'nightfall':
      requireHost(me);
      return { ...s, game: play.nightfall(gameOf(s), now) };
    case 'ready':
      return { ...s, game: play.ready(gameOf(s), seatOf(me), now) };
    case 'swapCards':
      return { ...s, game: play.swapCards(gameOf(s), seatOf(me)) };
    case 'move':
      return { ...s, game: play.move(gameOf(s), seatOf(me), a, s.seconds, now) };
    case 'signup':
    case 'withdraw':
    case 'vote':
    case 'direction':
    case 'badge':
      return { ...s, game: play.dayAction(gameOf(s), seatOf(me), a, s.seconds, now) };
    case 'next':
      requireHost(me);
      return { ...s, game: play.next(gameOf(s), s.seconds, now) };
    case 'chat':
      return { ...s, game: play.chat(gameOf(s), seatOf(me), a.text, now) };
  }
}

export const timeUp = (s: RoomState, now: number): RoomState => ({ ...s, game: s.game && play.timeUp(s.game, s.seconds, now) });

export function memberOf(s: RoomState, token: string): Member {
  if (!Object.hasOwn(s.members, token)) throw new RoomError('signedOut');
  return s.members[token]!;
}

export function requireHost(m: Member) {
  if (m.kind !== 'host') throw new RoomError('notHost');
}

export function viewFor(s: RoomState, token: string, { online, voice }: Presence): RoomView {
  const me = memberOf(s, token);
  const steps = stepsOf(s.board);
  const bySeat = new Map(Object.entries(s.members).map(([t, m]) => [m.seat, { name: m.name, avatar: m.avatar, online: !!m.bot || online.has(t) }]));
  return {
    code: s.code,
    password: s.password,
    board: s.board,
    seconds: Object.fromEntries(steps.map((id) => [id, play.secondsFor(id, s.seconds)])),
    steps,
    seats: Array.from({ length: boardOf(s.board).players }, (_, i) => {
      const who = bySeat.get(i + 1);
      return { seat: i + 1, name: who?.name ?? null, avatar: who?.avatar ?? '', online: who?.online ?? false };
    }),
    voice,
    me: { kind: me.kind, name: me.name, avatar: me.avatar, seat: me.seat },
    game: s.game && play.gameView(s.game, me.seat),
    test: !!s.test,
  };
}

function gameOf(s: RoomState): play.Game {
  if (!s.game) throw new RoomError('notNow');
  return s.game;
}
function lobbyOnly(s: RoomState) {
  if (s.game) throw new RoomError('gameOn');
}
function seatOf(m: Member): number {
  if (m.seat === null) throw new RoomError('notNow');
  return m.seat;
}
const withSeat = (s: RoomState, token: string, seat: number | null): RoomState => ({
  ...s,
  members: { ...s.members, [token]: { ...s.members[token]!, seat } },
});
function unseat(s: RoomState, match: (seat: number) => boolean): RoomState {
  const members = Object.fromEntries(
    Object.entries(s.members).map(([t, m]) => [t, m.seat !== null && match(m.seat) ? { ...m, seat: null } : m]),
  );
  return { ...s, members };
}
