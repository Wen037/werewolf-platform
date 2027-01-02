import { unlikeOthers } from '../shared/avatar.ts';
import { Match } from '../engine/src/core/match.ts';
import { content, engine, OPEN_EYES, type GameState } from '../engine/src/index.ts';
import { findBoard } from '../shared/boards.ts';
import type { ClientMessage, RoomAction, RoomView, SkillView, TestAction, TesterView, TestMove } from '../shared/protocol.ts';
import type { DayAction } from './day.ts';
import { RoomError } from './errors.ts';
import * as play from './game.ts';
import { turnOf } from './night.ts';
import { applyAction, inSeat, memberOf, newRoom, requireHost, rulesOf, secondsOf, viewFor, type Outside, type Presence, type RoomState } from './room-state.ts';
import { checksKill } from './short-night.ts';

/** A device, and in a test room the seat its host has switched to. */
export interface Viewer {
  token: string;
  watching: number | null;
}

/**
 * The only optional skills simulated players use, because these cannot change who dies. Everything else
 * that decides the night is up to the tester; only the wolves' kill is made up when nobody voted,
 * also that of a wolf who kills alone, or its game might never end.
 */
const HARMLESS = new Set(['check', 'peek', 'mimic']);
const harmless = (state: GameState, skill: string) => HARMLESS.has(skill) && !(skill === 'check' && checksKill(state));
/** The tester does these as the host, whoever's phone is showing. */
const HOST_ONLY = new Set<RoomAction['type']>(['next', 'goBack', 'takeOver', 'resume', 'reveal']);
const LONE_KILL = 'knife';
/** More than any role can do in one step. */
const MOVES_PER_STEP = 5;

export const isTestAction = (m: ClientMessage): m is TestAction => m.type === 'watch' || m.type === 'skipStage' || m.type === 'redeal';

export function newTestRoom(code: string, password: string, board: unknown, token: string, hostName: unknown, avatar: unknown, account?: number, lang?: unknown): RoomState {
  const s: RoomState = { ...newRoom(code, password, board, token, hostName, avatar, account, lang), test: { taken: [] } };
  return fillSeats({ ...s, members: { [token]: inSeat(s.members[token]!, 1) } });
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
  return { ...s, test: { ...s.test, taken: [...new Set([...s.test!.taken, seat, ...(left === null ? [] : [left])])] } };
}

export function testAction(s: RoomState, viewer: Viewer, a: RoomAction | TestAction, viewers: Viewer[], outside: Outside): RoomState {
  if (isTestAction(a)) {
    requireTester(s, viewer);
    if (!s.game) throw new RoomError('notNow');
    if (a.type === 'redeal') return { ...s, test: { taken: [] }, game: play.newGame(s.board, outside.seed(), outside.now, outside.id(), undefined, rulesOf(s)) };
    if (a.type === 'skipStage') return nextStage(s, viewers, outside);
    throw new RoomError('badRequest');
  }
  if (!s.game) {
    // Simulated players make way for any change of seat or board, then fill what is left.
    const full = a.type === 'start' ? s : { ...s, members: Object.fromEntries(Object.entries(s.members).filter(([, m]) => !m.bot)) };
    return fillSeats(applyAction(full, viewer.token, a, outside));
  }

  // The tester stays the host, whoever's phone they are looking at.
  const actor = HOST_ONLY.has(a.type) ? viewer.token : actorOf(s, viewer);
  const next = applyAction(s, actor, a, outside);
  if (a.type === 'endGame') return { ...next, test: { taken: [] } };
  if (a.type === 'ready' && memberOf(s, actor).kind === 'host') return everyoneReady(next, outside.now);
  const seat = memberOf(s, actor).seat!;
  if (a.type === 'move') return packFollows(note(next, s.game, { seat, skill: a.skill, targets: a.targets, choice: a.choice, you: true }), seat, a.skill, a.targets, outside.now);
  if (a.type === 'confirmKill') return packConfirms(next, seat, outside.now);
  // Taking back a wolf's own skill leaves the votes alone.
  const voted = (r: RoomState) => Object.values(r.game!.state.night.teamVotes).some((votes) => seat in votes);
  if (a.type === 'takeBack') return voted(s) && !voted(next) ? packTakesBack(next, seat, outside.now) : next;
  if (a.type === 'vote') return { ...next, test: { ...next.test!, lead: a.target === null ? undefined : { at: play.momentOf(s.game), target: a.target } } };
  return next;
}

export const testTimeUp = nextStage;

function nextStage(s: RoomState, viewers: Viewer[], outside: Outside): RoomState {
  const game = s.game!;
  if (game.stage.kind === 'over' || game.stage.kind === 'manual') throw new RoomError('notNow');
  if (game.stage.kind === 'cards') return { ...s, test: { ...s.test, taken: [] }, game: play.nightfall(game, outside.now) };

  if (game.stage.kind !== 'night') {
    // What the tester chose but did not confirm counts now.
    for (const [seat, m] of Object.entries(game.drafts ?? {})) if (m.skill !== 'badge') s = note(s, game, { ...m, seat: Number(seat), you: true });
    const played = playDay(game, s.test!.lead, secondsOf(s), outside);
    // The last vote and a shot already open the next stage by themselves.
    const moved = played.stage.kind !== game.stage.kind;
    return { ...s, test: { ...s.test, taken: [] }, game: moved ? played : play.timeUp(played, secondsOf(s), outside.now, true) };
  }

  const free = freeSeats(s, viewers);
  const { part } = game.stage;
  const played = part === 'wake' ? wake(s, free, outside) : part === 'act' ? playSkills(packVotes(ownPicks(s), outside), free, outside) : s;
  return { ...played, test: { ...played.test, taken: [] }, game: play.timeUp(played.game!, secondsOf(s), outside.now, true) };
}

/** What the tester picked in this step. It can still change, so it is only written down when the step ends. */
const picked = (game: play.Game): TestMove[] =>
  Object.entries(game.picks ?? {}).flatMap(([seat, moves]) => moves.map((m) => ({ ...m, seat: Number(seat), you: true, at: play.momentOf(game), round: game.state.round, night: true })));

/** What the tester picked comes first, so that nobody plays over it. */
function ownPicks(s: RoomState): RoomState {
  const game = s.game!;
  return { ...s, game: play.usePicks(game), test: { ...s.test!, log: [...(s.test!.log ?? []), ...picked(game)] } };
}

/**
 * Simulated players use their own skills only when the step ends, so the tester can switch to anyone
 * and act for them until then.
 */
function playSkills(s: RoomState, free: number[], { seed }: Outside): RoomState {
  const now = s.game!.endsAt! - 1;
  for (const { seat } of s.game!.state.players) {
    for (let i = 0; i < MOVES_PER_STEP; i++) {
      const skills = turnOf(s.game!.state, seat, [])?.skills.filter((k) => !k.team && k.seats.length >= k.pick && (k.required || ((harmless(s.game!.state, k.skill) || k.skill === LONE_KILL) && free.includes(seat)))) ?? [];
      if (!skills.length) break;
      const k = pickOne(skills, seed);
      const targets = pickSome(k.skill === LONE_KILL ? k.seats.filter((x) => x !== seat) : k.seats, k.pick, seed);
      const choice = k.choices.length ? pickOne(k.choices, seed) : undefined;
      const next = tryMove(s.game!, seat, k, targets, choice, now);
      if (!next) break;
      s = note({ ...s, game: k.required ? play.draw(next, seat, { skill: k.skill, targets, choice }) : next }, s.game, { seat, skill: k.skill, targets, choice, you: false });
    }
  }
  return s;
}

/**
 * Simulated players sign up and vote when a stage of the day ends, for everyone the tester has not acted for.
 * They use no skills, and no sheriff picks an order: the tester taps it, or it is drawn as in a real room. Stops when a vote opens another stage.
 */
function playDay(g: play.Game, lead: { at: string; target: number } | undefined, seconds: play.Seconds, { now, seed }: Outside): play.Game {
  const start = g.stage.kind;
  const at = g.endsAt === null ? now : g.endsAt - 1;
  const chance = (n: number) => seed() % n === 0;
  const act = (seat: number, a: DayAction) => {
    if (g.stage.kind === start) g = attempt(() => play.dayAction(g, seat, a, seconds, at)) ?? g;
  };
  const { stage } = g;
  const led = lead?.at === play.momentOf(g) ? lead.target : null;
  const favourite = led ?? ('candidates' in stage && stage.candidates.length ? pickOne(stage.candidates, seed) : null);
  for (const { seat } of g.state.players) {
    const { day } = play.ownView(g, seat);
    if (!day) break;
    if (stage.kind === 'signup' && day.signedUp === undefined) act(seat, { type: 'signup', join: chance(3) });
    if ((stage.kind === 'sheriffVote' || stage.kind === 'exileVote') && stage.voters.includes(seat) && day.vote === undefined) {
      const choices = stage.candidates.filter((x) => x !== seat);
      if (choices.length) act(seat, { type: 'vote', target: favourite === seat || (led === null && chance(3)) ? pickOne(choices, seed) : favourite });
    }
    if (day.badge && !day.draft) act(seat, { type: 'badge', target: day.badge.length ? pickOne(day.badge, seed) : null });
  }
  return g;
}

/** Simulated players who do not know their own role: half of those who are called wake up, and nobody is ever wrong. */
function wake(s: RoomState, free: number[], { seed }: Outside): RoomState {
  const { state, stage, endsAt } = s.game!;
  const step = 'step' in stage ? stage.step : '';
  const m = new Match(content, state);
  for (const seat of free) {
    if (!engine.mayOpen(state, seat) || !m.guessSteps(seat).includes(step) || seed() % 2) continue;
    const move = { skill: OPEN_EYES, targets: [], choice: step };
    s = note({ ...s, game: play.move(s.game!, seat, move, {}, endsAt! - 1) }, s.game, { seat, ...move, you: false });
  }
  return s;
}

/** If nobody in the pack has voted when its step ends, all of it votes for one player outside the pack. */
function packVotes(s: RoomState, { seed }: Outside): RoomState {
  const now = s.game!.endsAt! - 1;
  let target: number | undefined;
  for (const { seat } of s.game!.state.players) {
    const turn = turnOf(s.game!.state, seat, []);
    const vote = turn?.skills.find((k) => k.team);
    if (!turn || !vote) continue;
    if (target === undefined && Object.keys(turn.votes ?? {}).length) return s;
    const prey = vote.seats.filter((x) => !turn.teammates?.includes(x));
    target ??= pickOne(prey.length ? prey : vote.seats, seed);
    const game = tryMove(s.game!, seat, vote, [target], undefined, now);
    if (game) s = note({ ...s, game }, s.game, { seat, skill: vote.skill, targets: [target], you: false });
  }
  return s;
}

/** The wolves the tester has not voted with tonight agree with the latest vote. */
function packFollows(s: RoomState, seat: number, skill: string, targets: number[], now: number): RoomState {
  for (const { seat: other } of s.game!.state.players) {
    if (other === seat || votedByTester(s, other, skill)) continue;
    const vote = turnOf(s.game!.state, other, [])?.skills.find((k) => k.team && k.skill === skill);
    const game = vote && tryMove(s.game!, other, vote, targets, undefined, now);
    if (game) s = note({ ...s, game }, s.game, { seat: other, skill, targets, you: false });
  }
  return s;
}

/** The wolves the tester has not voted with confirm together with the tester's. */
function packConfirms(s: RoomState, seat: number, now: number): RoomState {
  let game = s.game!;
  for (const other of play.unsure(game, seat) ?? []) {
    if (!votedByTester(s, other, 'wolfVote')) game = attempt(() => play.confirmKill(game, other, now)) ?? game;
  }
  return { ...s, game };
}

/** When the tester has taken back every vote, the votes that followed go too. */
function packTakesBack(s: RoomState, seat: number, now: number): RoomState {
  const at = play.momentOf(s.game);
  const log = (s.test!.log ?? []).filter((m) => m.at !== at || m.seat !== seat);
  if (log.some((m) => m.at === at && m.you)) return { ...s, test: { ...s.test!, log } };
  let game = s.game!;
  for (const m of log) if (m.at === at) game = attempt(() => play.takeBack(game, m.seat, undefined, now)) ?? game;
  return { ...s, game, test: { ...s.test!, log: log.filter((m) => m.at !== at) } };
}

const votedByTester = (s: RoomState, seat: number, skill: string) =>
  !!s.test!.log?.some((m) => m.you && m.seat === seat && m.skill === skill && m.at === play.momentOf(s.game));

/** Writes a move down for the tester. A changed vote replaces the earlier one. `before` is the game the move was made in. */
function note(s: RoomState, before: play.Game | null, m: Pick<TestMove, 'seat' | 'skill' | 'targets' | 'choice' | 'you'>): RoomState {
  const at = play.momentOf(before);
  const log = (s.test!.log ?? []).filter((x) => x.at !== at || x.seat !== m.seat || x.skill !== m.skill);
  return { ...s, test: { ...s.test!, log: [...log, { ...m, at, round: before!.state.round + (before!.stage.kind === 'night' ? 0 : play.firstDay(before!.state)), night: before!.stage.kind === 'night' }] } };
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
    if (!taken.has(seat)) members[`bot-${seat}`] = { kind: 'player', name: `Bot ${seat}`, avatar: unlikeOthers(`bot-${seat}`, Object.values(members).map((m) => m.avatar)), seat, bot: true };
  }
  return { ...s, members };
}

function testerView(s: RoomState, watching: number | null): TesterView {
  const { game } = s;
  return {
    watching,
    log: game ? [...(s.test!.log ?? []), ...picked(game)] : [],
    seats: game ? game.state.players.map(({ seat }) => ({
      seat,
      // Somebody who does not know their own role still shows it to the tester.
      roles: (game.state.rules.guessRoles ? game.state.players[seat - 1]! : game.hands[seat]!).cards.map((c) => c.role),
      acting: isActing(game, seat),
    })) : [],
  };
}

/** Has something to do that others do not. */
function isActing(g: play.Game, seat: number): boolean {
  const { turn, day } = play.ownView(g, seat);
  const { stage } = g;
  // Everyone may wake at any step, so that marks nobody.
  if (!day) return turn !== null && !turn.open;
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
