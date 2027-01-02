import { engine } from '../engine/src/index.ts';
import { boardProblem, findBoard, sheriffRuns, wolfCanGuard, robotFits, type Board, type Lang } from '../shared/boards.ts';
import { isAvatar, ROBOT, unlikeOthers } from '../shared/avatar.ts';
import { BENCH_SECONDS, HOST_SEAT, NAME_MAX, type ClaimView, type Envelope, type WolfGuard, type RoomAction, type RoomView, type SpeakingFrom, type TestMove } from '../shared/protocol.ts';
import { daySteps, timersOf, SECONDS_MAX, SECONDS_MIN, type DayStep } from '../shared/steps.ts';
import { engineBoard } from './board.ts';
import { RoomError } from './errors.ts';
import * as play from './game.ts';
import { hadBoth, renamed } from './renamed.ts';
import * as robots from './robot-seat.ts';

/** Raise this when saved rooms change, and teach `migrate` to read the older ones. A new optional field does not need it. */
export const STATE_VERSION = 4;

/** Reads a room saved by an earlier version. A game cannot go on under new code, but the people keep their seats. */
export function migrate(saved: RoomState): RoomState | null {
  if (saved.version === STATE_VERSION) return renamed(hadBoth(saved.board) ? withoutGame(saved) : saved);
  return saved.version === 3 ? withoutGame(saved) : null;
}

const withoutGame = (saved: RoomState): RoomState => ({ ...saved, version: STATE_VERSION, game: null, ...(saved.test && { test: { taken: [] } }) });

export interface Member {
  kind: 'host' | 'player' | 'screen';
  name: string;
  /** Gave no name, so the name follows the seat, in this language. */
  unnamed?: Lang;
  avatar: string;
  seat: number | null;
  /** Nobody's phone: a simulated player in a test room, or the robot player in any other. */
  bot?: true;
  /** Whose games these are. Missing for someone who is not signed in. */
  account?: number;
  /** Stood up or was moved out of a seat, and has not sat down since. */
  stood?: true;
  /** Asks for another member's place, from a new phone. */
  claim?: { id: number; seat: number; agreed: string[] };
}

interface Bench {
  token: string;
  name: string;
  account?: number;
  until: number;
}

/** Stays on the server. Browsers only ever get `viewFor`. */
export interface RoomState {
  version: number;
  code: string;
  password: string;
  board: string;
  /** Seconds the host changed; the rest use the board's, or the defaults. */
  seconds: play.Seconds;
  /** Missing until the host changes it. */
  wolfGuard?: WolfGuard;
  speakingFrom?: SpeakingFrom;
  /** Keyed by the member's secret token. */
  members: Record<string, Member>;
  game: play.Game | null;
  /** When the room was made, and when its game last reached a new stage. Rooms saved before these were added have none. */
  opened?: number;
  moved?: number;
  /** Ids of the latest actions, so one that is sent again does not count twice. */
  done?: string[];
  /** Whom the host moved out of a seat, and until when they may not sit. Kept apart from the members, so leaving does not end it. */
  benched?: Bench[];
  /** Only in a test room. Set when the room is made and never added later, so a real room cannot become one. */
  test?: {
    /** Seats the tester has looked at in this stage. Simulated play uses no optional skill for them. */
    taken: number[];
    /** Optional, because rooms saved before it was added have none. */
    log?: TestMove[];
    /** The tester's latest vote by day. Simulated players vote the same in that stage. */
    lead?: { at: string; target: number };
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
  id: () => string;
  online: ReadonlySet<string>;
}

/** Enough for 18 players plus spectating screens and people who rejoin on a new phone. */
const MEMBER_LIMIT = 40;
const DONE_KEEP = 200;
/** The host cannot vouch for a new host's phone, so this many players do. */
const AGREE_ON_HOST = 2;

export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') throw new RoomError('badName');
  const name = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!name || [...name].length > NAME_MAX) throw new RoomError('badName');
  return name;
}

const PLAYER_NAME = { zh: '玩家', en: 'Player ' };
/** Takes a seat, or none. The seat's number is in the name of someone who gave none, so that the table can tell them apart. */
export const inSeat = <M extends Member>(m: M, seat: number | null): M => ({ ...m, seat, ...(m.unnamed && { name: `${PLAYER_NAME[m.unnamed]}${seat ?? ''}`.trim() }) });

export const isBlank = (name: unknown) => typeof name === 'string' && !name.trim();

/** Someone who comes into the room. `lang` is for whoever gives no name. */
function newcomer(kind: 'host' | 'player', name: unknown, avatar: unknown, account?: number, lang?: unknown): Member {
  const unnamed = isBlank(name) && (lang === 'zh' || lang === 'en') ? lang : undefined;
  const rest = { kind, avatar: cleanAvatar(avatar), seat: null, account };
  return unnamed ? inSeat({ ...rest, name: '', unnamed }, null) : { ...rest, name: cleanName(name) };
}

export function cleanAvatar(raw: unknown): string {
  if (!isAvatar(raw)) throw new RoomError('badRequest');
  return raw;
}

function boardOf(id: unknown): Board {
  const board = findBoard(id);
  if (!board || boardProblem(board)) throw new RoomError('badRequest');
  return board;
}

/** The timed stages of each board used so far, the night first. The night order is the same for every deal, so any seed will do. */
const boardSteps = new Map<string, string[]>();
function stepsOf(board: string): string[] {
  const known = boardSteps.get(board);
  if (known) return known;
  const { roles } = findBoard(board)!;
  const night: string[] = engine.newGame({ board: engineBoard(board), seed: 1 }).steps.flatMap(timersOf);
  /** Day stages that only some boards have. */
  const only: Partial<Record<DayStep, boolean>> = { verdict: !!roles['detective'], dusk: !!roles['pufferfish'], revote: !!roles['sequencePrince'], rescue: !!roles['alchemist'] };
  const day = (Object.keys(daySteps) as DayStep[]).filter((id) => only[id] ?? true);
  const all = [...night, ...day];
  boardSteps.set(board, all);
  return all;
}

export function newRoom(code: string, password: string, board: unknown, token: string, hostName: unknown, avatar: unknown, account?: number, lang?: unknown): RoomState {
  const host = newcomer('host', hostName, avatar, account, lang);
  return { version: STATE_VERSION, code, password, board: boardOf(board).id, seconds: {}, members: { [token]: host }, game: null };
}

/**
 * Who has to go when the room is full: never the host or anyone in a seat. Otherwise one person could join until
 * there is no place left for a player's new phone. Whoever is away goes first, then who only watches, and the oldest of those.
 */
function leastNeeded(s: RoomState, online: ReadonlySet<string>): string | undefined {
  const need = ([token, m]: [string, Member]) => (online.has(token) ? 4 : 0) + (m.kind === 'screen' ? 2 : m.claim ? 1 : 0);
  return Object.entries(s.members).filter(([, m]) => m.kind !== 'host' && m.seat === null).sort((a, b) => need(a) - need(b))[0]?.[0];
}

export function addMember(s: RoomState, token: string, kind: 'player' | 'screen', name?: unknown, avatar?: unknown, account?: number, online: ReadonlySet<string> = new Set(), lang?: unknown): RoomState {
  // The host of a test room sees every role, so nobody may join it as a player.
  if (s.test && kind === 'player') throw new RoomError('testRoom');
  const member: Member = kind === 'screen' ? { kind, name: '', avatar: '', seat: null } : newcomer(kind, name, avatar, account, lang);
  const full = Object.keys(s.members).length >= MEMBER_LIMIT;
  const goes = full ? leastNeeded(s, online) : undefined;
  if (full && goes === undefined) throw new RoomError('roomFull');
  const stay = Object.fromEntries(Object.entries(s.members).filter(([t]) => t !== goes));
  // Someone who joins again keeps their face, although their old phone is still here.
  const others = Object.values(stay).filter((m) => member.unnamed || m.name !== member.name).map((m) => m.avatar);
  return { ...s, members: { ...stay, [token]: { ...member, avatar: unlikeOthers(member.avatar, others) } } };
}

/**
 * Runs an action that a phone may send again after a dropped connection. It counts once, and only
 * in the stage it was meant for: what has been settled is never changed afterwards.
 */
export function once(s: RoomState, { id, at }: Envelope, run: () => RoomState): RoomState {
  if (id !== undefined && s.done?.includes(id)) return s;
  if (at !== undefined && at !== play.momentOf(s.game)) throw new RoomError('tooLate');
  const next = run();
  return id === undefined ? next : { ...next, done: [...(s.done ?? []), id].slice(-DONE_KEEP) };
}

/** The robot player answers whatever has changed. */
function withRobot(s: RoomState, now: number): RoomState {
  return s.game?.robot ? { ...s, game: robots.react(s.game, s.board, secondsOf(s), now) } : s;
}

export function applyAction(s: RoomState, token: string, a: RoomAction, outside: Outside): RoomState {
  return withRobot(act(s, token, a, outside), outside.now);
}

function act(s: RoomState, token: string, a: RoomAction, { now, seed, id, online }: Outside): RoomState {
  const me = memberOf(s, token);
  switch (a.type) {
    case 'sit': {
      lobbyOnly(s);
      if (me.kind === 'screen') throw new RoomError('badRequest');
      if (!Number.isInteger(a.seat) || a.seat < 1 || a.seat > boardOf(s.board).players) throw new RoomError('badRequest');
      if (me.seat !== a.seat && Object.values(s.members).some((m) => m.seat === a.seat)) throw new RoomError('seatTaken');
      if ((benchedUntil(s, token) ?? 0) > now) throw new RoomError('benched');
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
      return kick(s, a.seat, now);
    case 'addRobot': {
      requireHost(me);
      lobbyOnly(s);
      const board = boardOf(s.board);
      if (s.test || robotOf(s) || !robotFits(board) || !Number.isInteger(a.seat) || a.seat < 1 || a.seat > board.players) throw new RoomError('badRequest');
      if (Object.values(s.members).some((m) => m.seat === a.seat)) throw new RoomError('seatTaken');
      return withMember(s, ROBOT, { kind: 'player', name: ROBOT_NAME[a.lang], avatar: ROBOT, seat: a.seat, bot: true });
    }
    case 'setBoard': {
      requireHost(me);
      lobbyOnly(s);
      const board = boardOf(a.board);
      const robot = robotOf(s);
      return { ...unseat(s, (seat) => seat > board.players || (seat === robot?.seat && !robotFits(board))), board: board.id };
    }
    case 'setSeconds': {
      requireHost(me);
      lobbyOnly(s);
      const valid = Number.isInteger(a.seconds) && a.seconds >= SECONDS_MIN && a.seconds <= SECONDS_MAX;
      if (!valid || !stepsOf(s.board).includes(a.step)) throw new RoomError('badRequest');
      return { ...s, seconds: { ...s.seconds, [a.step]: a.seconds } };
    }
    case 'setSpeakingFrom':
      requireHost(me);
      lobbyOnly(s);
      return { ...s, speakingFrom: a.rule };
    case 'setWolfGuard':
      requireHost(me);
      lobbyOnly(s);
      return { ...s, wolfGuard: a.rule };
    case 'start': {
      requireHost(me);
      lobbyOnly(s);
      if (!isFull(s)) throw new RoomError('notReady');
      const robot = robotOf(s)?.seat;
      if (robot == null) return { ...s, game: play.newGame(s.board, seed(), now, id(), undefined, rulesOf(s)) };
      return { ...s, game: robots.seated(play.newGame(s.board, seed(), now, id(), robots.dealWith(s.board, robot, seed()), rulesOf(s)), robot, seed()) };
    }
    case 'endGame':
      requireHost(me);
      // At night the host's phone must look like everyone else's, so there is nothing for the host to press.
      if (gameOf(s).stage.kind === 'night') throw new RoomError('notNow');
      return { ...s, game: null };
    case 'takeOver':
      requireHost(me);
      return { ...s, game: play.takeOver(gameOf(s), now) };
    case 'resume':
      requireHost(me);
      return { ...s, game: play.resume(gameOf(s), secondsOf(s), now) };
    case 'reveal':
      requireHost(me);
      return { ...s, game: play.reveal(gameOf(s), s.board, a.winner, id()) };
    case 'nightfall':
      requireHost(me);
      return { ...s, game: play.nightfall(gameOf(s), now) };
    case 'ready':
      return { ...s, game: play.ready(gameOf(s), seatOf(me), now) };
    case 'swapCards':
      return { ...s, game: play.swapCards(gameOf(s), seatOf(me)) };
    case 'move':
      return { ...s, game: play.move(gameOf(s), seatOf(me), a, secondsOf(s), now) };
    case 'choose':
      return { ...s, game: play.choose(gameOf(s), seatOf(me), a, now) };
    case 'signup':
    case 'withdraw':
    case 'vote':
    case 'direction':
    case 'badge':
      return { ...s, game: play.dayAction(gameOf(s), seatOf(me), a, secondsOf(s), now) };
    case 'next':
      requireHost(me);
      return { ...s, game: play.next(gameOf(s), secondsOf(s), now) };
    case 'goBack':
      requireHost(me);
      return { ...s, game: play.goBack(gameOf(s), secondsOf(s), now) };
    case 'takeBack':
      return { ...s, game: play.takeBack(gameOf(s), seatOf(me), a.skill, now) };
    case 'confirmKill':
      return { ...s, game: play.confirmKill(gameOf(s), seatOf(me), now) };
    case 'chat':
      return { ...s, game: play.chat(gameOf(s), seatOf(me), a.text, now) };
    case 'carryOn':
      seatOf(me);
      return { ...s, game: play.carryOn(gameOf(s), now, true) };
    case 'claim': {
      if (me.kind !== 'player' || me.seat !== null || s.test) throw new RoomError('badRequest');
      const { claim: _old, ...rest } = me;
      if (a.seat === null) return withMember(s, token, rest);
      if (!ownerOf(s, a.seat)) throw new RoomError('badRequest');
      return withMember(s, token, { ...rest, claim: { id: seed(), seat: a.seat, agreed: [] } });
    }
    case 'answerClaim':
      return answerClaim(s, token, a.claim, a.ok, online);
  }
}

/** Whose place a claim is about. */
const ownerOf = (s: RoomState, seat: number) =>
  Object.entries(s.members).find(([, m]) => !m.bot && (seat === HOST_SEAT ? m.kind === 'host' : m.seat === seat));

const isNight = (s: RoomState) => s.game?.stage.kind === 'night';

/** The host recognises everyone else; the other seated players recognise the host. */
const mayAnswer = (asked: Member, owner: Member) => (owner.kind === 'host' ? asked.kind !== 'host' && asked.seat !== null : asked.kind === 'host');

function answerClaim(s: RoomState, token: string, id: number, ok: boolean, online: ReadonlySet<string>): RoomState {
  // At night nobody's phone may ask or show anything of its own.
  if (isNight(s)) throw new RoomError('notNow');
  const [newToken, claimer] = Object.entries(s.members).find(([, m]) => m.claim?.id === id && m.seat === null) ?? [];
  const [oldToken, owner] = (claimer && ownerOf(s, claimer.claim!.seat)) ?? [];
  if (!newToken || !claimer || !oldToken || !owner) throw new RoomError('notNow');
  if (!mayAnswer(memberOf(s, token), owner)) throw new RoomError('notHost');
  const { claim, ...rest } = claimer;
  if (!ok) return withMember(s, newToken, rest);
  // A phone that is still in use is not lost, so nobody can take its place.
  if (online.has(oldToken)) throw new RoomError('stillOnline');

  const agreed = [...new Set([...claim!.agreed, token])];
  const askable = Object.values(s.members).filter((m) => !m.bot && mayAnswer(m, owner)).length;
  if (agreed.length < (owner.kind === 'host' ? Math.min(AGREE_ON_HOST, askable) : 1)) return withMember(s, newToken, { ...claimer, claim: { ...claim!, agreed } });
  const { [oldToken]: _old, ...members } = s.members;
  return { ...s, members: { ...members, [newToken]: owner } };
}

function claimsFor(s: RoomState, token: string): ClaimView[] {
  if (isNight(s)) return [];
  const me = memberOf(s, token);
  return Object.values(s.members).flatMap(({ claim, seat, name, account }) => {
    const owner = claim && seat === null && ownerOf(s, claim.seat)?.[1];
    if (!owner || !mayAnswer(me, owner)) return [];
    return [{ id: claim.id, seat: claim.seat, owner: owner.name, name, account: owner.account === undefined ? 'none' : owner.account === account ? 'same' : 'other', agreed: claim.agreed.includes(token) }];
  });
}

export function timeUp(s: RoomState, now: number, voice: boolean): RoomState {
  if (!s.game) return s;
  const game = robots.finish(s.game, s.board, secondsOf(s));
  // What the robot did may have opened the next stage already.
  const moved = play.momentOf(game) !== play.momentOf(s.game);
  return withRobot({ ...s, game: moved ? game : play.timeUp(game, secondsOf(s), now, voice) }, now);
}

/** Goes on with a night that was waiting for the voice. */
export const voiceBack = (s: RoomState, now: number): RoomState =>
  s.game && play.waiting(s.game) ? { ...s, game: play.carryOn(s.game, now, false) } : s;

/** The judge has said the words of this moment. */
export function lineRead(s: RoomState, at: string, now: number): RoomState {
  const game = s.game && play.lineRead(s.game, at, secondsOf(s), now);
  return game === s.game ? s : { ...s, game };
}

export function memberOf(s: RoomState, token: string): Member {
  if (!Object.hasOwn(s.members, token)) throw new RoomError('signedOut');
  return s.members[token]!;
}

/** A player without a seat. The big screen is on the table, so it counts as part of the game. */
export const watchesOnly = (m: Member) => m.kind === 'player' && m.seat === null;

/** The board's own times, and over them what the host changed. */
const boardSeconds = (s: RoomState, board: Board): play.Seconds => ({ ...board.seconds, ...s.seconds });
export const secondsOf = (s: RoomState): play.Seconds => boardSeconds(s, boardOf(s.board));

/** What the host changed about the rules, for the engine. */
export function rulesOf({ board: id, wolfGuard, speakingFrom }: RoomState): play.Rules {
  const board = boardOf(id);
  return { ...(wolfGuard && wolfCanGuard(board) && { wolfGuard }), ...(speakingFrom && sheriffRuns(board) && { speakingFrom }) };
}

const isFull = (s: RoomState, board = boardOf(s.board)) => Object.values(s.members).filter((m) => m.seat !== null).length === board.players;

export function requireHost(m: Member) {
  if (m.kind !== 'host') throw new RoomError('notHost');
}

export function viewFor(s: RoomState, token: string, { online, voice }: Presence): RoomView {
  const me = memberOf(s, token);
  const board = boardOf(s.board);
  const steps = stepsOf(s.board);
  const set = boardSeconds(s, board);
  const bySeat = new Map(Object.entries(s.members).map(([t, m]) => [m.seat, { name: m.name, avatar: m.avatar, online: isNight(s) || !!m.bot || online.has(t), robot: !!m.bot && !s.test }]));
  return {
    code: s.code,
    password: s.password,
    board: s.board,
    seconds: Object.fromEntries(steps.map((id) => [id, play.secondsFor(id, set)])),
    wolfGuard: s.wolfGuard ?? 'blocks',
    speakingFrom: s.speakingFrom ?? 'sheriff',
    steps,
    seats: Array.from({ length: board.players }, (_, i) => {
      const who = bySeat.get(i + 1);
      return { seat: i + 1, name: who?.name ?? null, avatar: who?.avatar ?? '', online: who?.online ?? false, ...(who?.robot && { robot: true }) };
    }),
    voice,
    me: { kind: me.kind, name: me.name, avatar: me.avatar, seat: me.seat, claim: me.seat === null ? (me.claim?.seat ?? null) : null, benched: s.game ? null : benchedUntil(s, token), watching: watchesOnly(me) && (!!me.stood || !!s.game || isFull(s, board)) },
    claims: claimsFor(s, token),
    game: s.game && { ...play.gameView(s.game, me.seat, s.board), ...(me.kind === 'host' && s.game.stage.kind === 'over' && s.game.manual && { fill: s.game.manual.key }) },
    test: !!s.test,
  };
}

const ROBOT_NAME = { zh: '机器人', en: 'Robot' };
/** The robot player. Simulated players of a test room are not robots. */
const robotOf = (s: RoomState): Member | undefined => (s.test ? undefined : Object.values(s.members).find((m) => m.bot));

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
const withMember = (s: RoomState, token: string, m: Member): RoomState => ({ ...s, members: { ...s.members, [token]: m } });
function withSeat(s: RoomState, token: string, seat: number | null): RoomState {
  const { claim: _settled, stood: _sits, ...me } = s.members[token]!;
  return withMember(s, token, { ...inSeat(me, seat), ...(seat === null && { stood: true }) });
}
/** Simulated players leave the room. Anyone else goes on watching, and has to wait before sitting down again. */
function kick(s: RoomState, seat: number, now: number): RoomState {
  const [token, who] = Object.entries(s.members).find(([, m]) => m.seat === seat) ?? [];
  if (!token || !who) return s;
  if (who.bot) {
    const { [token]: _gone, ...members } = s.members;
    return { ...s, members };
  }
  const next = withSeat(s, token, null);
  if (who.kind === 'host') return next;
  const others = (s.benched ?? []).filter((b) => b.until > now && b.token !== token);
  return { ...next, benched: [...others, { token, name: who.name, account: who.account, until: now + BENCH_SECONDS * 1000 }] };
}
/** Joining again gives a new token, so someone who left is recognised by their account or name. */
function benchedUntil(s: RoomState, token: string): number | null {
  const me = memberOf(s, token);
  if (me.kind !== 'player') return null;
  const mine = (s.benched ?? []).filter((b) =>
    b.token === token || (b.account !== undefined && b.account === me.account) || (!me.unnamed && b.name === me.name && !Object.hasOwn(s.members, b.token)));
  return mine.length ? Math.max(...mine.map((b) => b.until)) : null;
}
function unseat(s: RoomState, match: (seat: number) => boolean): RoomState {
  const members = Object.fromEntries(
    // A robot has no reason to stay without a seat.
    Object.entries(s.members).filter(([, m]) => !(m.bot && m.seat !== null && match(m.seat))).map(([t, m]) => [t, m.seat !== null && match(m.seat) ? inSeat(m, null) : m]),
  );
  return { ...s, members };
}
