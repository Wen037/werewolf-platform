import { content, engine, isFlowAction, mvp, OPEN_EYES, RuleError, type Action, type GameState, type RoleId, type RuleValue, type Seat } from '../engine/src/index.ts';
import { CHAT_MAX, type CardView, type DrawnPick, type GameView, type Move, type PublicEvent, type RecordEntry, type Stage, type TurnView } from '../shared/protocol.ts';
import { mayTakeOver, sidesOf } from '../shared/fill.ts';
import { Match } from '../engine/src/core/match.ts';
import { DAWN_COUNTDOWN, WAKE_SECONDS, daySteps, defaultSeconds, happens, stageSeconds, timerOf } from '../shared/steps.ts';
import { engineBoard } from './board.ts';
import { afterTalk, dayStage, dayView, firstBeside, isDayStage, lastCall, lastWordsSince, leftSince, newsSince, silentNight, skipExit, statuses, toDayAction, votesOf, type DayAction, type DayStage } from './day.ts';
import { drawnAtEnd, packKillAtEnd, type Drawn } from './chance.ts';
import { RoomError } from './errors.ts';
import { toAction, turnOf, type ChatLine } from './night.ts';
import { decided, endNight, gone, idle, matters } from './short-night.ts';
import { pastOf, remember, type Seen } from './past.ts';
import { goesOn, opening } from './stage-record.ts';
import type { Robot } from './robot.ts';

/** Time for the judge to say "Night falls, close your eyes" or "Wolves, close your eyes". */
const PAUSE_MS = 6_000;
/** The judge says who closes their eyes, then two quiet seconds. */
const CLOSE_MS = 4_000;
/** The wolves may only now learn whom they kill. Every table waits this long, however early they agreed. */
const CLOSE_WOLVES_MS = 6_000;
/** The judge asks everyone to compose their faces, then counts down. */
const DAWN_MS = 5_000 + DAWN_COUNTDOWN * 1000;
/** Time for the judge to finish asking before the countdown reaches the set number of seconds. */
const VOICE_MS = 4_000;
/** The call to run, after the reminder to look at one's own phone. */
const VOICE_TURNS_MS = 5_000;
/** Enough for every phone to hear of the countdown before it starts. */
const COUNT_MS = 600;
/** Even the shortest step lets the judge finish asking before counting down the last five seconds. */
const SHORTEST_STEP_MS = 12_000;
/** Time for the news: some for opening, and more for each event. It ends sooner when the voice has read it out. */
const NEWS_MS = 5_000;
const NEWS_EACH_MS = 3_000;
/** After the last vote, so that also the last voter can still change a wrong tap. */
const LAST_CHANGE_MS = 3_000;
/** More for a vote, to see who voted for whom. The voice does not read that out. */
const NEWS_VOTE_MS = 4_000;
const CHAT_KEEP = 100;

interface Hand { cards: CardView[]; /** Missing in games from before it was added. */ lost?: CardView[]; combos: string[] }

/** One game. Holds every secret, so it never leaves the server; players get `gameView`. */
export interface Game {
  state: GameState;
  stage: Stage;
  endsAt: number | null;
  ready: number[];
  chat: ChatLine[];
  /** What was picked in this step of the night. It counts when the step ends. */
  picks?: Record<Seat, Move[]>;
  /** The wolves who confirmed their kill in this step. */
  sure?: Seat[];
  /** How much of the engine's log has been announced. */
  told: number;
  /** What the whole table has been told. Missing in games from before there was a record. */
  record?: RecordEntry[];
  /** How much of the engine's log has been looked at for last words. */
  heard: number;
  /** What chance picked for players who did not choose. */
  drawn?: Drawn[];
  /** What each player was shown on earlier turns. */
  seen?: Seen;
  /** The last day on which the open talk has begun. */
  talked: number;
  /**
   * What each player sees as their own cards. A loss during the night is not copied here until it has been
   * announced; otherwise a player's own phone would give it away while they run for sheriff.
   */
  hands: Record<Seat, Hand>;
  /** Votes of the current stage of the day. They can change until it ends, so the engine gets them only then. */
  ballots?: Record<Seat, Seat | null>;
  /** Chosen by day but not confirmed: whom to shoot, to name, or to give the badge. It counts when time is up. */
  drafts?: Record<Seat, Move>;
  /** Counts the stages of the day, so that an action meant for one vote never counts for the next. */
  opened: number;
  /** Cannot be guessed, because it becomes the link to the review. */
  id: string;
  /** When these cards were dealt, to tell this game from the next one. */
  deal: number;
  /** Stored in the database, so there is a review to look at. */
  kept?: true;
  /** The robot player, if there is one. */
  robot?: Robot;
  /** The players chose to go on without the voice. */
  quiet?: boolean;
  /** How every stage of this day began, the current one last, so that the host can go back. Empty again when night falls. */
  back?: Saved[];
  /** The host leads the game at the table: where the site stopped, and how much time was left. */
  paused?: { game: Saved; left: number | null };
  /** Finished that way. The key lets the host add to the review. */
  manual?: { day: number; out: Seat[]; key: string };
}
/** By day nothing changes what was seen and written at night, so there is no need to keep that again. */
type Saved = Omit<Game, 'back' | 'chat' | 'seen' | 'paused'>;
/** A day has fewer stages than this unless wolves and shots keep breaking it up. */
const BACK_KEEP = 12;

export type Seconds = Record<string, number>;
export const secondsFor = (id: string, set: Seconds) => set[id] ?? defaultSeconds(id);

/** Marks what the judge says differently when nobody knows their own role. */
const guessing = (s: GameState) => (s.rules.guessRoles ? { guess: true as const } : {});

/** What the host changed about the board's rules. */
export type Rules = Record<string, RuleValue>;

/** `roles`: by seat, when they have been dealt already. */
export function newGame(board: string, seed: number, now: number, id: string, roles?: RoleId[], rules: Rules = {}): Game {
  const state = engine.newGame({ board: engineBoard(board), seed, roles, rules });
  // Some boards begin with the day before the first night, which is day 0 here.
  return withState({ id, state, stage: { kind: 'cards', ...guessing(state) }, endsAt: null, ready: [], chat: [], deal: now, opened: 0, told: 0, heard: 0, talked: -1, hands: {} }, state);
}

export function ready(g: Game, seat: number, now: number): Game {
  if (g.stage.kind !== 'cards') throw new RoomError('notNow');
  const next = { ...g, ready: [...new Set([...g.ready, seat])] };
  return next.ready.length === g.state.players.length ? nightfall(next, now) : next;
}

export function swapCards(g: Game, seat: number): Game {
  if (g.stage.kind !== 'cards') throw new RoomError('notNow');
  return withState(g, apply(g.state, { type: 'arrange', seat, order: [1, 0] }));
}

/** Ends the look at the cards, even if someone has not confirmed. Then night falls, or the first talk begins. */
export function nightfall(g: Game, now: number): Game {
  if (g.stage.kind !== 'cards') throw new RoomError('notNow');
  const state = g.state.phase.kind === 'arrange' ? engine.apply(g.state, { type: 'next' }) : g.state;
  return state.phase.kind === 'speech' ? enter({ ...g, state }, {}, now) : fall({ ...g, state }, now);
}
const fall = (g: Game, now: number): Game => ({ ...g, stage: { kind: 'night', night: g.state.round, part: 'fall' }, endsAt: now + PAUSE_MS, back: undefined });

export function move(g: Game, seat: number, m: Move, seconds: Seconds, now: number): Game {
  // A skill named "next" would otherwise end the step for the whole table, whoever sent it.
  if (isFlowAction({ type: m.skill, seat })) throw new RoomError('badRequest');
  if (g.stage.kind !== 'night') return dayAction(g, seat, { type: 'move', ...m }, seconds, now);
  inTime(g, now, m.skill === OPEN_EYES ? 'wake' : 'act');
  if (m.skill !== OPEN_EYES) g = unsettle(g, seat);
  const state = apply(g.state, toAction(seat, m));
  // Confirmed, so it no longer waits for the end of the step.
  if (g.picks?.[seat]?.some((x) => x.skill === m.skill)) g = { ...g, picks: { ...g.picks, [seat]: g.picks[seat]!.filter((x) => x.skill !== m.skill) } };
  // Whoever wakes as the right role learns it at once.
  return m.skill === OPEN_EYES ? withState(g, state) : { ...g, state };
}

/** Picks a skill for the end of the step, also one that can be confirmed to use it sooner. The latest pick wins over an earlier one that it rules out, such as the other potion. */
export function choose(g: Game, seat: number, { skill, targets, choice }: Move, now: number): Game {
  if (g.stage.kind !== 'night') return draft(g, seat, { skill, targets }, now);
  inTime(g, now);
  g = unsettle(g, seat);
  const k = turnOf(g.state, seat, [])?.skills.find((x) => x.skill === skill);
  if (!k || k.team) throw new RoomError('notNow');
  const pick: Move = { skill, targets, ...(choice === undefined ? {} : { choice }) };
  let state = apply(g.state, toAction(seat, pick));
  const others = (g.picks?.[seat] ?? []).filter((m) => {
    const next = m.skill !== skill && use(state, seat, m);
    if (next) state = next;
    return !!next;
  });
  return { ...g, picks: { ...g.picks, [seat]: [...others, pick] } };
}

/** The same by day, for whoever is asked: an exit skill, the badge, or whom the detective names. */
function draft(g: Game, seat: Seat, m: Move, now: number): Game {
  const { stage } = g;
  if (stage.kind !== 'exit' && stage.kind !== 'verdict') throw new RoomError('notNow');
  if (g.endsAt === null || now >= g.endsAt) throw new RoomError('tooLate');
  const { skills, badge } = dayView(g.state, stage, seat);
  if (!(m.skill === 'badge' ? badge : skills.some((k) => k.skill === m.skill))) throw new RoomError('notNow');
  apply(g.state, toAction(seat, m));
  return { ...g, drafts: { ...g.drafts, [seat]: m } };
}

/** Time is up for whoever was asked by day: what they had chosen counts, and the rest is passed over. */
function endAsk({ state: before, drafts = {} }: Game): GameState {
  let state = before;
  let hit = false;
  // The badge last, because it cannot go to somebody who has just been shot.
  const all = Object.entries(drafts).sort(([, a], [, b]) => Number(a.skill === 'badge') - Number(b.skill === 'badge'));
  for (const [seat, m] of all) {
    const next = use(state, Number(seat), m);
    if (!next) continue;
    state = next;
    hit ||= m.skill !== 'badge' && m.targets.length > 0;
  }
  // Whoever has just been hit may have an exit skill too, so the question is asked again.
  return hit ? state : engine.apply(state, { type: 'next' });
}

/** Picks and votes only count when the step ends, so until then they can be removed. */
export function takeBack(g: Game, seat: number, skill: string | undefined, now: number): Game {
  inTime(g, now);
  g = unsettle(g, seat);
  const turn = turnOf(g.state, seat, []);
  if (!turn) throw new RoomError('notNow');
  const picks = { ...g.picks, [seat]: (g.picks?.[seat] ?? []).filter((m) => skill !== undefined && m.skill !== skill) };
  if (!turn.skills.some((k) => k.team && (skill === undefined || k.skill === skill))) return { ...g, picks };
  const state = structuredClone(g.state);
  for (const votes of Object.values(state.night.teamVotes)) delete votes[seat];
  return { ...g, state, picks };
}

/** The kill of a wolf without a pack. */
const LONE_KNIVES = ['knife', 'extraKnife'];

/** The wolves who decide on a kill together with this one: the pack that is awake, or a wolf who kills alone. Null for anyone else. */
function killers({ state }: Game, seat: Seat): { seats: Seat[]; pack: boolean } | null {
  // An extra kill on its own is confirmed like any other skill.
  const has = (x: Seat, team: boolean) => !!turnOf(state, x, [])?.skills.some((k) => (team ? k.team : k.skill === 'knife'));
  if (has(seat, true)) return { seats: state.players.map((p) => p.seat).filter((x) => has(x, true)), pack: true };
  return has(seat, false) ? { seats: [seat], pack: false } : null;
}

/** Who of them has not confirmed yet, null for anyone who has no kill to decide on. */
export function unsure(g: Game, seat: Seat): Seat[] | null {
  return killers(g, seat)?.seats.filter((x) => !g.sure?.includes(x)) ?? null;
}

/** A wolf who changes anything has to confirm again. Once all of them have confirmed they know the result, so it stands. */
function unsettle(g: Game, seat: Seat): Game {
  if (!g.sure?.length) return g;
  if (unsure(g, seat)?.length === 0) throw new RoomError('tooLate');
  return { ...g, sure: g.sure.filter((x) => x !== seat) };
}

/** A wolf confirms their choice, which may be to kill nobody. The step still runs its full time, so nobody else can tell. */
export function confirmKill(g: Game, seat: Seat, now: number): Game {
  inTime(g, now);
  const left = unsure(g, seat);
  if (!left) throw new RoomError('notNow');
  if (!left.includes(seat)) return g;
  // A vote for nobody counts as a choice, no vote does not.
  const { votes } = turnOf(g.state, seat, [])!;
  if (votes && votes[seat] === undefined && seat !== g.robot?.seat) throw new RoomError('refused');
  return { ...g, sure: [...(g.sure ?? []), seat] };
}

/** What this wolf sees of it: who has yet to confirm, and then whom they kill. */
function killView(g: Game, seat: Seat): Pick<TurnView, 'unsure' | 'kill'> {
  const who = killers(g, seat);
  if (!who) return {};
  const left = who.seats.filter((x) => !g.sure?.includes(x));
  // The robot confirms by itself, after everyone else.
  if (left.length) return { unsure: left.filter((x) => x !== g.robot?.seat) };
  const target = who.pack ? packKillAtEnd(usePicks(g).state) : null;
  const alone = (g.picks?.[seat] ?? []).filter((m) => LONE_KNIVES.includes(m.skill)).flatMap((m) => m.targets);
  return { unsure: [], kill: who.pack ? (target == null ? [] : [target]) : alone };
}

/** Uses everything that was picked in this step. */
export function usePicks({ picks = {}, ...g }: Game): Game {
  let { state } = g;
  for (const [seat, moves] of Object.entries(picks)) for (const m of moves) state = use(state, Number(seat), m) ?? state;
  return { ...g, state };
}

/** Null when the rules do not allow it. */
function use(state: GameState, seat: Seat, m: Move): GameState | null {
  try {
    return apply(state, toAction(seat, m));
  } catch (e) {
    if (e instanceof RoomError) return null;
    throw e;
  }
}

export function chat(g: Game, seat: number, raw: string, now: number): Game {
  const text = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!text || [...text].length > CHAT_MAX) throw new RoomError('badRequest');
  inTime(g, now);
  if (!turnOf(g.state, seat, [])?.chat) throw new RoomError('notNow');
  const step = (g.stage as { step: string }).step;
  return { ...g, chat: [...g.chat, { step, night: g.state.round, seat, text }].slice(-CHAT_KEEP) };
}

/**
 * Moves on when the time of the current stage is up. At night every step runs its full time, whoever is alive or connected.
 * Without the voice nobody knows whose turn it is, so the night then waits between two steps.
 * That depends on the voice alone, so it says nothing about any player.
 */
export function timeUp(before: Game, seconds: Seconds, now: number, voice: boolean): Game {
  const g = { ...before, ...(voice && { quiet: false }) };
  const { stage, state } = g;
  switch (stage.kind) {
    case 'cards':
    case 'manual':
    case 'over':
      return g;
    case 'night': {
      if (waiting(g)) return g;
      if (stage.part === 'dawn') return settle(g, endNight(state, stage.night), seconds, now);
      if (stage.part === 'wake' && acts(state, stage.step, stage.night)) return act(g, stage.step, seconds, now);
      const endsAt = voice || g.quiet ? now + (stage.part === 'wake' ? CLOSE_MS : stage.part !== 'act' ? PAUSE_MS : stage.step === 'wolves' ? CLOSE_WOLVES_MS : CLOSE_MS) : null;
      if (stage.part === 'wake') return { ...g, stage: { kind: 'night', night: stage.night, part: 'close', step: stage.step }, endsAt };
      if (stage.part !== 'act') return endsAt === null ? { ...g, endsAt } : openStep(g, seconds, now);
      const used = usePicks(g);
      return { ...used, drawn: [...(used.drawn ?? []), ...drawnAtEnd(used.state)], seen: remember(g.seen ?? {}, used.state, g.chat, packKillAtEnd(used.state)), stage: { ...stage, part: 'close' }, endsAt };
    }
    case 'news':
    case 'lastWords':
      return enter(g, seconds, now);
    case 'campaign':
      return stage.round === 1 ? open(g, lastCall(state), seconds, now) : settle(g, engine.apply(state, { type: 'next' }), seconds, now);
    case 'direction': {
      // The sheriff did not choose, so the order drawn at random stands.
      const drawn = settle(g, engine.apply(state, { type: 'direction', seat: stage.sheriff, clockwise: state.speaking!.clockwise }), seconds, now);
      if (drawn.stage.kind !== 'speech') return drawn;
      const record = drawn.record?.map((e, i, all) => (i === all.length - 1 && 'order' in e ? { ...e, order: { ...e.order, start: 'silent' as const } } : e));
      const silent: Game = { ...drawn, record, stage: { ...drawn.stage, start: 'silent' } };
      return { ...silent, back: [...drawn.back!.slice(0, -1), saved(silent)] };
    }
    case 'exit':
    case 'verdict':
      return settle(g, endAsk(g), seconds, now);
    case 'sheriffVote':
    case 'exileVote':
      return settle(g, count(g), seconds, now);
    default:
      return settle(g, engine.apply(state, { type: 'next' }), seconds, now);
  }
}

/** The host ends a stage that waits for people to finish talking. */
export function next(g: Game, seconds: Seconds, now: number): Game {
  if (!isDayStage(g.stage) || g.stage.kind === 'over' || g.endsAt !== null) throw new RoomError('notNow');
  return timeUp(g, seconds, now, true);
}

/** The stage of this day that the host can go back to: never past a night, because by then people have learned secrets from it. */
function earlier({ back = [], opened, stage }: Game): Saved | undefined {
  return stage.kind === 'night' || stage.kind === 'manual' ? undefined : back.findLast((b) => b.opened !== opened);
}

/** Starts the stage before this one again, as it first opened. Everyone can read in the record that this happened. */
export function goBack(g: Game, seconds: Seconds, now: number): Game {
  const to = earlier(g);
  if (!to) throw new RoomError('notNow');
  const stage = to.stage as DayStage;
  const before = to.record ?? [];
  const kept = (g.record ?? []).slice(before.length).filter((e) => 'back' in e);
  // A new number, so that nothing sent for the first time around counts now.
  const again: Game = { ...g, ...to, drafts: undefined, opened: g.opened + 1, endsAt: endOf(stage, seconds, now), quiet: g.quiet, record: [...before, ...kept, { day: stage.day, back: stage.kind }] };
  return { ...again, back: [...g.back!.slice(0, g.back!.indexOf(to)), saved(again)] };
}
const saved = ({ back: _b, chat: _c, seen: _s, paused: _p, ...rest }: Game): Saved => rest;

/** The host leads the rest of the game at the table. The site stops, and every role stays as secret as before, also from the host. */
export function takeOver(g: Game, now: number): Game {
  const { stage } = g;
  if (!isDayStage(stage) || !mayTakeOver(stage, g.record ?? [], !!g.state.rules.guessRoles && stage.day === 0)) throw new RoomError('notNow');
  return { ...g, stage: { kind: 'manual', day: stage.day }, endsAt: null, opened: g.opened + 1, paused: { game: saved(g), left: g.endsAt === null ? null : g.endsAt - now } };
}

/** The site goes on where it stopped. A countdown starts again, because nobody was looking. */
export function resume({ paused, ...g }: Game, seconds: Seconds, now: number): Game {
  if (g.stage.kind !== 'manual' || !paused) throw new RoomError('notNow');
  const { game, left } = paused;
  const endsAt = left === null ? null : endOf(game.stage as DayStage, seconds, now) ?? now + Math.max(left, NEWS_MS);
  const again: Game = { ...g, ...game, opened: g.opened + 1, endsAt, quiet: g.quiet };
  return { ...again, back: g.back?.map((b) => (b.opened === game.opened ? saved(again) : b)) };
}

/** The game was finished at the table. Everyone sees every role at once, so there is no way back. */
export function reveal({ paused: _p, ...g }: Game, board: string, winner: string, key: string): Game {
  const { stage, state } = g;
  if (stage.kind !== 'manual') throw new RoomError('notNow');
  if (!sidesOf(board).includes(winner)) throw new RoomError('badRequest');
  const { context } = new Match(content, state);
  const players = state.players.map(({ seat, lost, cards }) => ({ seat, roles: [...lost, ...cards].map((c) => c.role), score: 0, items: [] }));
  const winners = state.players.map((p) => p.seat).filter((x) => context.sideOf(x) === winner);
  return {
    ...g, opened: g.opened + 1, back: undefined, manual: { day: stage.day, out: state.players.filter((p) => p.out).map((p) => p.seat), key },
    stage: { kind: 'over', manual: true, day: stage.day, winner, winners, players, mvp: [] },
  };
}

/** The night has stopped between two steps until the voice is back. */
export const waiting = (g: Game) => g.stage.kind === 'night' && g.endsAt === null;

/** Gives the voice time to say the last line again, then goes on. */
export function carryOn(g: Game, now: number, quiet: boolean): Game {
  if (!waiting(g)) throw new RoomError('notNow');
  return { ...g, quiet, endsAt: now + PAUSE_MS };
}

/** By day nobody has to wait for a line that has been said: the news ends, and a countdown gets just its own seconds. */
export function lineRead(g: Game, at: string, seconds: Seconds, now: number): Game {
  const { stage, endsAt } = g;
  if (endsAt === null || !isDayStage(stage) || momentOf(g) !== at) return g;
  // Who voted for whom is not read out, so it stays a while longer.
  const look = stage.kind === 'news' && stage.events.some((e) => 'votes' in e) ? NEWS_VOTE_MS : 0;
  const end = stage.kind in daySteps ? now + stageSeconds(stage, seconds) * 1000 + COUNT_MS : now + look;
  return end < endsAt ? { ...g, endsAt: end } : g;
}

/** The same for everyone, and different for every stage of every deal. */
export function momentOf(g: Game | null): string {
  if (!g) return '';
  const { stage } = g;
  if (stage.kind === 'night') return [g.deal, stage.kind, stage.night, stage.part, 'step' in stage ? stage.step : ''].join(':');
  return [g.deal, stage.kind, g.opened].join(':');
}

/** The latest vote counts. Once everyone has voted, only a moment is left to change it. */
function vote(g: Game, seat: Seat, target: Seat | null, now: number): Game {
  const { stage } = g;
  if (stage.kind !== 'sheriffVote' && stage.kind !== 'exileVote') throw new RoomError('notNow');
  if (!stage.voters.includes(seat) || (target !== null && !stage.candidates.includes(target))) throw new RoomError('refused');
  const ballots = { ...g.ballots, [seat]: target };
  // The robot goes by the others, so it votes when the time is up.
  const complete = stage.voters.every((x) => x in ballots || x === g.robot?.seat);
  return { ...g, ballots, endsAt: complete ? Math.min(g.endsAt!, now + LAST_CHANGE_MS) : g.endsAt };
}

/** Closes a vote. The engine counts by itself as soon as it has every vote. */
function count(g: Game): GameState {
  const { phase } = g.state;
  let { state } = g;
  for (const [seat, target] of Object.entries(g.ballots ?? {})) {
    try {
      state = apply(state, { type: 'vote', seat: Number(seat), target });
    } catch (e) {
      // Someone who may no longer vote or be voted for, because of what happened since.
      if (!(e instanceof RoomError)) throw e;
    }
  }
  return state.log.length === g.state.log.length && state.phase.kind === phase.kind ? engine.apply(state, { type: 'next' }) : state;
}

const NO_ACTIONS: Stage['kind'][] = ['news', 'lastWords', 'over'];
export function dayAction(g: Game, seat: Seat, a: DayAction, seconds: Seconds, now: number): Game {
  if (!isDayStage(g.stage) || NO_ACTIONS.includes(g.stage.kind)) throw new RoomError('notNow');
  if (g.endsAt !== null && now >= g.endsAt) throw new RoomError('tooLate');
  if (a.type === 'vote') return vote(g, seat, a.target, now);
  const state = apply(g.state, toDayAction(seat, a));
  if (g.drafts?.[seat]) {
    const { [seat]: _done, ...drafts } = g.drafts;
    g = { ...g, drafts };
  }
  if (a.type === 'withdraw') g = record(g, { day: state.round, event: { type: 'withdraw', seat } });
  // Passing the badge must not cut short the time others have for their exit skills. It is announced at the end.
  const news = newsSince(state, g.told).filter((e) => !(g.stage.kind === 'exit' && g.stage.asks && (e.type === 'badgePassed' || e.type === 'badgeTorn')));
  if (news.length || state.phase.kind === 'night') return settle(g, state, seconds, now);
  const stage = g.stage.kind === 'lastCall' && state.phase.kind === 'campaign' ? lastCall(state) : stageOf(g, state);
  if (stage.kind !== g.stage.kind) return settle(g, state, seconds, now);
  // The stage goes on, so it keeps how it began.
  const kept = 'dawn' in g.stage ? { dawn: g.stage.dawn } : 'start' in g.stage ? { start: g.stage.start } : {};
  return { ...withState(g, state), stage: { ...stage, ...kept } as DayStage };
}

/** After a change by day: first the judge says what happened, then the next stage opens. */
function settle(g: Game, before: GameState, seconds: Seconds, now: number): Game {
  const state = skipExit(before);
  const after = withState(g, state);
  const events = newsSince(state, g.told);
  const dawn = g.stage.kind === 'night';
  const write = (list: PublicEvent[]) => record(after, ...list.filter((e) => e.type !== 'gameOver').map((event) => ({ day: dayOf(state), event })));
  // The result comes at once, together with what ended the game.
  if (state.phase.kind === 'ended') {
    const last = events.filter((e) => e.type !== 'gameOver' && !('votes' in e));
    return open({ ...write(events), told: state.log.length }, { ...stageOf(g, state), events: last, dawn } as DayStage, seconds, now);
  }
  // From the second night on nobody who left at night has last words, and the judge says so with the news.
  const speakers = lastWordsSince(state, g.told);
  // A wolf who died at night and then broke off the day still speaks.
  const silenced = events.some((e) => e.type === 'nightDeaths' && e.seats.some((x) => !speakers.includes(x)));
  if (silenced && silentNight(state, g.told)) events.splice(events.findLastIndex((e) => e.type === 'nightDeaths' || e.type === 'followed') + 1, 0, { type: 'noLastWords' });
  // Any other last words come right after the exit skills, so this is when the judge can say that there are none.
  const settled = state.phase.kind === 'night' || state.phase.kind === 'speech';
  if (settled && !silentNight(state, g.heard) && leftSince(state, g.heard) && !lastWordsSince(state, g.heard).length) events.push({ type: 'noLastWords' });
  // Who runs is said together with who speaks first.
  const quiet = !events.length || (state.phase.kind === 'campaign' && events.every((e) => e.type === 'signup'));
  if (quiet) return enter({ ...write(events), told: state.log.length }, seconds, now);
  return { ...write(events), opened: g.opened + 1, told: state.log.length, stage: { kind: 'news', day: dayOf(state), dawn, events }, endsAt: now + NEWS_MS + events.reduce((sum, e) => sum + NEWS_EACH_MS + ('votes' in e ? NEWS_VOTE_MS : 0), 0) };
}

/** The robot does not talk, so its turn goes to the next player. It has a score, but the MVP is one of the people. */
function stageOf({ robot }: Game, state: GameState): DayStage {
  const stage = dayStage(state);
  if (!robot) return stage;
  const { seat } = robot;
  const people = (seats: Seat[]) => seats.filter((x) => x !== seat);
  switch (stage.kind) {
    // Someone has to be named even if everyone else is gone.
    case 'speech': return people(stage.order).length ? { ...stage, order: people(stage.order) } : stage;
    case 'exilePk': return stage.tied.includes(seat) ? { ...stage, silent: seat } : stage;
    case 'direction': return { ...stage, first: { clockwise: firstBeside(state, true, seat), counter: firstBeside(state, false, seat) } };
    case 'over': return { ...stage, mvp: mvp(people(stage.winners), Object.fromEntries(stage.players.map((p) => [p.seat, p.score]))) };
    default: return stage;
  }
}

function open(g: Game, stage: DayStage, seconds: Seconds, now: number): Game {
  const next: Game = { ...record(g, ...opening(g, stage)), stage, ballots: undefined, drafts: undefined, opened: g.opened + 1, endsAt: endOf(stage, seconds, now) };
  // The result shows every role, so there is no way back from it.
  return { ...next, back: stage.kind === 'over' ? undefined : [...(g.back ?? []), saved(next)].slice(-BACK_KEEP) };
}

/** When a stage that opens now is over. Null when it waits for the host. */
function endOf(stage: DayStage, seconds: Seconds, now: number): number | null {
  const voice = stage.kind === 'signup' && stage.turns ? VOICE_TURNS_MS : VOICE_MS;
  return stage.kind in daySteps ? now + voice + stageSeconds(stage, seconds) * 1000 : null;
}

const record = (g: Game, ...entries: RecordEntry[]): Game => ({ ...g, record: [...(g.record ?? []), ...entries] });

function enter(g: Game, seconds: Seconds, now: number): Game {
  const { state } = g;
  // On a day that began before the news of the night, whoever left in the first one speaks before the vote.
  if (['night', 'speech', 'exileVote', 'verdict'].includes(state.phase.kind)) {
    const seats = lastWordsSince(state, g.heard).filter((x) => x !== g.robot?.seat);
    g = { ...g, heard: state.log.length };
    if (seats.length) return open(g, { kind: 'lastWords', day: dayOf(state), seats }, seconds, now);
  }
  if (state.phase.kind === 'night') return fall(g, now);
  const stage = stageOf(g, state);
  const dawn = g.stage.kind === 'night';
  // The Bear is heard before the election.
  const firstLook = dawn || (g.stage.kind === 'news' && g.stage.dawn);
  // Everybody has to look, so that nobody can tell who was turned.
  if (stage.kind === 'signup') return open(g, { ...stage, dawn, ...(firstLook && stage.day === 1 && state.steps.includes('awakened') && { turns: true }) }, seconds, now);
  // Nothing came of it, so the last call before the vote goes on as well.
  if (stage.kind === 'campaign' && goesOn(g) && g.back?.at(-1)?.stage.kind === 'lastCall') return open(g, lastCall(state), seconds, now);
  if (stage.kind === 'campaign') return open(g, { ...stage, dawn }, seconds, now);
  // Nothing about the night has been told, so nobody has said yet that it is over.
  const morning = dawn && (stage.kind === 'speech' || stage.kind === 'direction') ? { dawn: true as const } : {};
  if (stage.kind !== 'speech') return open(g, { ...stage, ...morning }, seconds, now);
  const again = g.talked === state.round;
  g = { ...g, talked: state.round };
  return open(g, again ? { ...stage, start: 'again' } : { ...stage, ...morning }, seconds, now);
}

/** The engine counts the coming night as soon as the day is over. */
const dayOf = (s: GameState) => (s.phase.kind === 'night' ? s.round - 1 : s.round);

function withState(g: Game, state: GameState): Game {
  const hands = { ...g.hands };
  for (const { seat, alive } of state.players) {
    if (hands[seat] && (!alive || state.unannounced.includes(seat))) continue;
    const { cards, lost, combos } = engine.hand(state, seat);
    const plain = ({ role, copied }: CardView): CardView => ({ role, copied });
    hands[seat] = { cards: cards.map(plain), lost: lost.map(plain), combos };
  }
  return { ...g, state, hands };
}

type NightStage = Extract<Stage, { kind: 'night' }>;

/** The steps of all wolf roles. The Masked Wolf only acts on the dance, and nobody dances in a short night. */
const WOLF_STEPS = new Set(Object.values(content.roles).filter((r) => r.camp === 'wolf').flatMap((r) => Object.keys(r.night)).filter((id) => id !== 'masker'));

/**
 * After the Blood Moon self-destructs no good skill works, so only the wolves are called and then day breaks.
 * Everyone saw it happen, so the short night gives nothing away.
 */
const onlyWolves = (s: GameState, night: number): boolean =>
  s.log.some((e) => e.type === 'selfDestruct' && e.day === night - 1 && s.log.some((x) => x.type === 'revealed' && x.role === 'bloodMoon' && x.seat === e.seat && x.day === e.day));

/** Somebody may have something to do in this step tonight. On other nights it is only for whoever thinks that this is their role. */
const acts = (s: GameState, step: string, night: number): boolean => happens(step, night, !!s.rules.guessRoles) && !idle(s, step, night);

/** The players whose step it is use their skills. */
function act(g: Game, step: string, seconds: Seconds, now: number): Game {
  const { night } = g.stage as NightStage;
  const endsAt = now + Math.max(VOICE_MS + secondsFor(timerOf(step, night), seconds) * 1000, SHORTEST_STEP_MS);
  return { ...g, sure: undefined, stage: { kind: 'night', night, part: 'act', step, ...(engine.asksToOpen(g.state) && guessing(g.state)) }, endsAt };
}

/** Opens the next step of the night. The step that just ended is only left here, because after the last one the engine knows who died. */
function openStep(g: Game, seconds: Seconds, now: number): Game {
  const stage = g.stage as NightStage;
  const { night } = stage;
  let { state } = g;
  if (stage.part === 'close' && state.phase.kind === 'night' && state.steps[state.phase.step] === stage.step) state = engine.apply(state, { type: 'next' });
  const short = onlyWolves(state, night);
  const over = decided(state);
  while (state.phase.kind === 'night' && state.round === night) {
    const step = state.steps[state.phase.step]!;
    const asks = engine.asksToOpen(state);
    if ((asks ? !gone(state, step) : acts(state, step, night)) && (!short || WOLF_STEPS.has(step)) && (!over || matters(state))) {
      if (!asks) return act({ ...g, state }, step, seconds, now);
      // Always the same time, whether or not anyone is left who may wake.
      return { ...g, state, stage: { kind: 'night', night, part: 'wake', step }, endsAt: now + VOICE_MS + WAKE_SECONDS * 1000 };
    }
    // `next` would use a skill that has to be used, such as the dance. In a short night only the wolves act.
    const { step: at } = state.phase;
    state = short && at + 1 < state.steps.length ? { ...state, phase: { kind: 'night', step: at + 1 } } : engine.apply(state, { type: 'next' });
  }
  // Nobody has to compose their face any more: the judge announces who won.
  if (state.phase.kind === 'ended') return settle(g, state, seconds, now);
  // The deaths stay out of the game until daybreak, or the phones would show them too early.
  return { ...g, stage: { kind: 'night', night, part: 'dawn' }, endsAt: now + DAWN_MS };
}

/** Writes down what was picked at random for somebody in a test room. */
export const draw = (g: Game, seat: Seat, { skill, targets, choice }: Move): Game =>
  ({ ...g, drawn: [...(g.drawn ?? []), { seat, night: g.state.round, skill, targets, ...(choice === undefined ? {} : { choice }) }] });

/** In the first stage of the morning, each player may see what chance picked for them. Who was turned is shown to the one who did it all night. */
function drawnFor({ stage, drawn = [] }: Game, seat: Seat): DrawnPick[] {
  const night = stage.kind === 'night' ? stage.night : 'dawn' in stage && stage.dawn ? stage.day : null;
  return drawn.filter((d) => d.seat === seat && d.night === night && (stage.kind !== 'night' || d.skill === 'convert'))
    .map(({ skill, targets, choice }) => ({ skill, targets, ...(choice === undefined ? {} : { choice }) }));
}

export function gameView(g: Game, seat: number | null, board: string): GameView {
  const { endsAt } = g;
  // The engine counts a day before the first night as 0, the players count it as the first.
  const shown = <T extends object>(x: T): T => ('day' in x ? { ...x, day: (x.day as number) + firstDay(g.state) } : x);
  const stage = shown(g.stage);
  return {
    stage,
    at: momentOf(g),
    endsAt,
    next: afterTalk(g.state, g.stage),
    back: (earlier(g)?.stage as DayStage | undefined)?.kind ?? null,
    ready: g.ready.length,
    seats: statuses(g.state, board),
    sheriff: g.state.sheriff,
    ...(g.state.verdict ? { calm: true } : {}),
    record: (g.record ?? []).map(shown),
    votes: votesOf(g.state).map(shown),
    review: g.kept ? g.id : null,
    me: seat === null ? null : ownView(g, seat),
  };
}

/** What has to be added to the engine's days, so that the first one is day 1. */
export const firstDay = (s: GameState): number => (s.rules.guessRoles ? 1 : 0);

/** What only this player may see. */
export function ownView(g: Game, seat: number): NonNullable<GameView['me']> {
  const { stage } = g;
  return {
    ...g.hands[seat]!,
    lost: g.hands[seat]!.lost ?? [],
    ...told(g.state, seat),
    // Only a mimic changes how a player looks to others.
    mimic: g.state.players[seat - 1]!.disguise,
    order: engine.myTurn(g.state, seat)?.number ?? null,
    // The engine is in the night already while the exile is being announced. A wolf who is called first must not learn it then.
    armed: (g.state.phase.kind === 'night' && stage.kind !== 'night' ? null : engine.armed(g.state, seat)?.team) ?? null,
    // The engine is in the night already while the exile is announced, and this would give away what the exiled player was.
    knife: stage.kind === 'night' ? engine.knifeStatus(g.state, seat) : null,
    turned: knowsTurned(g, seat),
    drawn: drawnFor(g, seat),
    ready: g.ready.includes(seat),
    past: pastOf(g.state, g.seen ?? {}, seat),
    turn: turnView(g, seat),
    day: isDayStage(stage) ? dayView(g.state, stage, seat, g.ballots, g.drafts?.[seat]) : null,
  };
}

/** On a board where nobody knows their own role: the next player's, and what came of waking up. */
function told(s: GameState, seat: Seat) {
  const neighbour = engine.neighbour(s, seat);
  const { opened } = s.players[seat - 1]!;
  return neighbour ? { neighbour, ...(opened && { opened }) } : {};
}

/** Turned into a wolf, once that night is over. During the night nobody may see it, not even that player. */
function knowsTurned({ state, stage }: Game, seat: Seat): boolean {
  if (engine.turnedTo(state, seat) === null) return false;
  const when = state.log.find((e) => e.type === 'converted' && e.target === seat)?.night ?? 1;
  return stage.kind !== 'night' || stage.night > when;
}

function turnView(g: Game, seat: Seat): TurnView | null {
  const { stage, state, chat, picks } = g;
  if (stage.kind !== 'night') return null;
  // Everyone who has not woken yet is asked the same, whatever their role.
  if (stage.part === 'wake') return engine.mayOpen(state, seat) ? { skills: [], picks: [], used: [], sealed: false, open: true, chat: null } : null;
  const turn = stage.part === 'act' ? turnOf(state, seat, chat) : null;
  return turn && { ...turn, picks: picks?.[seat] ?? [], ...killView(g, seat) };
}

function inTime(g: Game, now: number, part: 'wake' | 'act' = 'act') {
  if (g.stage.kind !== 'night' || g.stage.part !== part) throw new RoomError('notNow');
  if (g.endsAt === null || now >= g.endsAt) throw new RoomError('tooLate');
}

function apply(state: GameState, a: Action): GameState {
  try {
    return engine.apply(state, a);
  } catch (e) {
    if (e instanceof RuleError) throw new RoomError('refused');
    throw e;
  }
}
