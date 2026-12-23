import { findBoard } from '../shared/boards.ts';
import type { ClientMessage, RoomAction, RoomView, SkillView, TestAction, TesterView } from '../shared/protocol.ts';
import type { DayAction } from './day.ts';
import { RoomError } from './errors.ts';
import * as play from './game.ts';
import { turnOf } from './night.ts';
import { applyAction, memberOf, newRoom, requireHost, viewFor, type Outside, type Presence, type RoomState } from './room-state.ts';

/** A device, and in a test room the seat its host has switched to. */
export interface Viewer {
  token: string;
  watching: number | null;
}

/** An optional skill is left unused about one time in this many. */
const SKIP_ONE_IN = 4;
/** More than any role can do in one step. */
const MOVES_PER_STEP = 5;

export const isTestAction = (m: ClientMessage): m is TestAction => m.type === 'watch' || m.type === 'skipStage' || m.type === 'redeal';

export function newTestRoom(code: string, password: string, board: unknown, token: string, hostName: unknown, avatar: unknown, account?: number): RoomState {
  const s: RoomState = { ...newRoom(code, password, board, token, hostName, avatar, account), test: { taken: [] } };
  return fillSeats({ ...s, members: { [token]: { ...s.members[token]!, seat: 1 } } });
}

/** What one device sees. In a real room, and for a test room's big screen, this is just `viewFor`. */
export function deviceView(s: RoomState, viewer: Viewer, presence: Presence): RoomView {
  const view = viewFor(s, actorOf(s, viewer), presence);
  return isTester(s, viewer) ? { ...view, tester: testerView(s, view.me.seat) } : view;
}

/** Notes which seats the tester has looked at, so that simulated play does not act for them in this stage. */
export function watch(s: RoomState, viewer: Viewer, seat: number): RoomState {
  requireTester(s, viewer);
  if (!tokenAt(s, seat)) throw new RoomError('badRequest');
  const left = seatShown(s, viewer);
  return { ...s, test: { taken: [...new Set([...s.test!.taken, seat, ...(left === null ? [] : [left])])] } };
}

export function testAction(s: RoomState, viewer: Viewer, a: RoomAction | TestAction, viewers: Viewer[], outside: Outside): RoomState {
  if (isTestAction(a)) {
    requireTester(s, viewer);
    if (!s.game) throw new RoomError('notNow');
    if (a.type === 'redeal') return { ...s, test: { taken: [] }, game: play.newGame(s.board, outside.seed(), outside.now, outside.id()) };
    if (a.type === 'skipStage') return nextStage(s, viewers, outside);
    throw new RoomError('badRequest');
  }
  if (!s.game) {
    // Simulated players make way for any change of seat or board, then fill what is left.
    const full = a.type === 'start' ? s : { ...s, members: Object.fromEntries(Object.entries(s.members).filter(([, m]) => !m.bot)) };
    return fillSeats(applyAction(full, viewer.token, a, outside));
  }

  const actor = actorOf(s, viewer);
  const next = applyAction(s, actor, a, outside);
  if (a.type === 'endGame') return { ...next, test: { taken: [] } };
  if (a.type === 'ready' && memberOf(s, actor).kind === 'host') return everyoneReady(next, outside.now);
  if (a.type === 'move') return packFollows(next, memberOf(s, actor).seat!, a.skill, a.targets, viewers, outside.now);
  return next;
}

export const testTimeUp = nextStage;

function nextStage(s: RoomState, viewers: Viewer[], outside: Outside): RoomState {
  const game = s.game!;
  if (game.stage.kind === 'over') throw new RoomError('notNow');
  if (game.stage.kind === 'cards') return { ...s, test: { taken: [] }, game: play.nightfall(game, outside.now) };

  if (game.stage.kind !== 'night') {
    const played = playDay(game, freeSeats(s, viewers), s.seconds, outside);
    // The last vote and a shot already open the next stage by themselves.
    const moved = played.stage.kind !== game.stage.kind;
    return { ...s, test: { taken: [] }, game: moved ? played : play.timeUp(played, s.seconds, outside.now, true) };
  }

  const played = game.stage.part === 'act' ? playSkills(game, freeSeats(s, viewers), outside.seed) : game;
  const next: RoomState = { ...s, test: { taken: [] }, game: play.timeUp(played, s.seconds, outside.now, true) };
  return { ...next, game: packVotes(next.game!, freeSeats(next, viewers), outside) };
}

/**
 * Simulated players use their own skills only when the step ends, so the tester can switch to anyone
 * and act for them until then.
 */
function playSkills(g: play.Game, seats: number[], seed: () => number): play.Game {
  const now = g.endsAt! - 1;
  for (const seat of seats) {
    for (let i = 0; i < MOVES_PER_STEP; i++) {
      const skills = turnOf(g.state, seat, [])?.skills.filter((k) => !k.team && k.seats.length >= k.pick) ?? [];
      if (!skills.length) break;
      const k = pickOne(skills, seed);
      if (!k.required && seed() % SKIP_ONE_IN === 0) break;
      const next = tryMove(g, seat, k, pickSome(k.seats, k.pick, seed), k.choices.length ? pickOne(k.choices, seed) : undefined, now);
      if (!next) break;
      g = next;
    }
  }
  return g;
}

/** Simulated players sign up, vote and use their skills when a stage of the day ends. Stops when that opens another stage. */
function playDay(g: play.Game, seats: number[], seconds: play.Seconds, { now, seed }: Outside): play.Game {
  const start = g.stage.kind;
  const at = g.endsAt === null ? now : g.endsAt - 1;
  const chance = (n: number) => seed() % n === 0;
  const act = (seat: number, a: DayAction) => {
    if (g.stage.kind === start) g = attempt(() => play.dayAction(g, seat, a, seconds, at)) ?? g;
  };
  const { stage } = g;
  const favourite = 'candidates' in stage && stage.candidates.length ? pickOne(stage.candidates, seed) : null;
  for (const seat of seats) {
    const { day } = play.gameView(g, seat).me!;
    if (!day) break;
    if (stage.kind === 'signup' && day.signedUp === undefined) act(seat, { type: 'signup', join: chance(3) });
    if ((stage.kind === 'sheriffVote' || stage.kind === 'exileVote') && stage.voters.includes(seat) && day.vote === undefined) {
      const choices = stage.candidates.filter((x) => x !== seat);
      if (choices.length) act(seat, { type: 'vote', target: favourite === seat || chance(3) ? pickOne(choices, seed) : favourite });
    }
    if (stage.kind === 'direction' && stage.sheriff === seat) act(seat, { type: 'direction', clockwise: chance(2) });
    if (day.badge) act(seat, { type: 'badge', target: day.badge.length ? pickOne(day.badge, seed) : null });
    for (const k of day.skills) {
      // Wolves never blow themselves up; the tester can do that.
      if (k.skill === 'selfDestruct' || (stage.kind === 'exit' ? chance(SKIP_ONE_IN) : stage.kind !== 'verdict' && !chance(SKIP_ONE_IN))) continue;
      act(seat, { type: 'move', skill: k.skill, targets: k.pick ? [pickOne(k.seats, seed)] : [] });
    }
  }
  return g;
}

/** Simulated wolves vote as soon as the step opens, all for one player outside the pack. */
function packVotes(g: play.Game, seats: number[], { now, seed }: Outside): play.Game {
  let target: number | undefined;
  for (const seat of seats) {
    const turn = turnOf(g.state, seat, []);
    const vote = turn?.skills.find((k) => k.team);
    if (!turn || !vote) continue;
    const prey = vote.seats.filter((x) => !turn.teammates?.includes(x));
    target ??= pickOne(prey.length ? prey : vote.seats, seed);
    g = tryMove(g, seat, vote, [target], undefined, now) ?? g;
  }
  return g;
}

/** When the tester votes as one wolf, the simulated wolves agree. */
function packFollows(s: RoomState, seat: number, skill: string, targets: number[], viewers: Viewer[], now: number): RoomState {
  let game = s.game!;
  for (const other of freeSeats(s, viewers)) {
    const vote = other === seat ? undefined : turnOf(game.state, other, [])?.skills.find((k) => k.team && k.skill === skill);
    if (vote) game = tryMove(game, other, vote, targets, undefined, now) ?? game;
  }
  return { ...s, game };
}

function everyoneReady(s: RoomState, now: number): RoomState {
  let game = s.game!;
  for (const p of game.state.players) if (game.stage.kind === 'cards') game = play.ready(game, p.seat, now);
  return { ...s, game };
}

function tryMove(g: play.Game, seat: number, k: SkillView, targets: number[], choice: string | undefined, now: number): play.Game | null {
  return attempt(() => play.move(g, seat, { skill: k.skill, targets, choice }, {}, now));
}

function attempt(run: () => play.Game): play.Game | null {
  try {
    return run();
  } catch (e) {
    if (e instanceof RoomError) return null;
    throw e;
  }
}

function fillSeats(s: RoomState): RoomState {
  const members = { ...s.members };
  const taken = new Set(Object.values(members).map((m) => m.seat));
  for (let seat = 1; seat <= findBoard(s.board)!.players; seat++) {
    if (!taken.has(seat)) members[`bot-${seat}`] = { kind: 'player', name: `Bot ${seat}`, avatar: `bot-${seat}`, seat, bot: true };
  }
  return { ...s, members };
}

function testerView(s: RoomState, watching: number | null): TesterView {
  const { game } = s;
  return {
    watching,
    seats: game ? game.state.players.map(({ seat }) => ({
      seat,
      roles: game.hands[seat]!.cards.map((c) => c.role),
      acting: isActing(game, seat),
    })) : [],
  };
}

/** Has something to do that others do not. */
function isActing(g: play.Game, seat: number): boolean {
  const { turn, day } = play.gameView(g, seat).me!;
  const { stage } = g;
  if (!day) return turn !== null;
  if (stage.kind === 'exit') return !!day.badge || day.skills.length > 0;
  return (stage.kind === 'direction' && stage.sheriff === seat) || (stage.kind === 'verdict' && stage.seat === seat);
}

const isTester = (s: RoomState, { token }: Viewer) => !!s.test && memberOf(s, token).kind === 'host';
function requireTester(s: RoomState, viewer: Viewer) {
  if (!s.test) throw new RoomError('badRequest');
  requireHost(memberOf(s, viewer.token));
}

const tokenAt = (s: RoomState, seat: number | null) => Object.keys(s.members).find((t) => seat !== null && s.members[t]!.seat === seat);

/** The member a device sees and acts as: itself, unless it is a test room's host who switched during a game. */
function actorOf(s: RoomState, viewer: Viewer): string {
  return (isTester(s, viewer) && s.game && tokenAt(s, viewer.watching)) || viewer.token;
}
const seatShown = (s: RoomState, viewer: Viewer) => memberOf(s, actorOf(s, viewer)).seat;

/** Seats the tester is not looking at now and has not looked at in this stage. */
function freeSeats(s: RoomState, viewers: Viewer[]): number[] {
  const busy = new Set<number | null>([...s.test!.taken, ...viewers.map((v) => seatShown(s, v))]);
  return s.game!.state.players.map((p) => p.seat).filter((x) => !busy.has(x));
}

const pickOne = <T>(list: readonly T[], seed: () => number): T => list[seed() % list.length]!;
function pickSome(list: readonly number[], n: number, seed: () => number): number[] {
  const rest = [...list];
  return Array.from({ length: n }, () => rest.splice(seed() % rest.length, 1)[0]!);
}
