import { content, engine, isFlowAction, mvp, OPEN_EYES, RuleError, type Action, type GameState, type RoleId, type Seat } from '../engine/src/index.ts';
import { CHAT_MAX, type CardView, type DrawnPick, type GameView, type Move, type PublicEvent, type RecordEntry, type Stage, type TurnView } from '../shared/protocol.ts';
import { COUNTDOWN, WAKE_SECONDS, daySteps, defaultSeconds, happens, stageSeconds, timerOf } from '../shared/steps.ts';
import { engineBoard } from './board.ts';
import { afterTalk, dayStage, dayView, firstAfter, isDayStage, lastCall, lastWordsSince, leftSince, newsSince, silentNight, skipExit, statuses, toDayAction, votesOf, type DayAction, type DayStage } from './day.ts';
import { drawnAtEnd, mayDraw, type Drawn } from './chance.ts';
import { RoomError } from './errors.ts';
import { toAction, turnOf, type ChatLine } from './night.ts';
import { decided, endNight, idle, matters } from './short-night.ts';
import { pastOf, remember, type Seen } from './past.ts';
import type { Robot } from './robot.ts';

/** Time for the judge to say "Night falls, close your eyes" or "Wolves, close your eyes". */
const PAUSE_MS = 6_000;
/** The judge says who closes their eyes, then two quiet seconds. */
const CLOSE_MS = 4_000;
/** The judge asks everyone to compose their faces, then counts down. */
const DAWN_MS = 5_000 + COUNTDOWN * 1000;
/** Time for the judge to finish asking before the countdown reaches the set number of seconds. */
const VOICE_MS = 4_000;
/** Enough for every phone to hear of the countdown before it starts. */
const COUNT_MS = 600;
/** The names of the candidates take longer, and the time to vote is short. */
const VOICE_VOTE_MS = 8_000;
/** Even the shortest step lets the judge finish asking before counting down the last five seconds. */
const SHORTEST_STEP_MS = 12_000;
/** Time for the news: some for opening, and more for each event. It ends sooner when the voice has read it out. */
const NEWS_MS = 5_000;
const NEWS_EACH_MS = 3_000;
/** After the last vote, so that also the last voter can still change a wrong tap. */
const LAST_CHANGE_MS = 3_000;
/** More for a vote, to see who voted for whom. The voice reads out every voter for the sheriff, but not in an exile vote. */
const NEWS_VOTE_MS = 4_000;
const NEWS_VOTER_MS = 1_100;
const NEWS_ROW_MS = 2_500;
const CHAT_KEEP = 100;

interface Hand { cards: CardView[]; combos: string[] }

/** One game. Holds every secret, so it never leaves the server; players get `gameView`. */
export interface Game {
  state: GameState;
  stage: Stage;
  endsAt: number | null;
  ready: number[];
  chat: ChatLine[];
  /** What was picked in this step of the night. It counts when the step ends. */
  picks?: Record<Seat, Move[]>;
  /** How much of the engine's log has been announced. */
  told: number;
  /** What the whole table has been told. Missing in games from before there was a record. */
  record?: RecordEntry[];
  /** How much of the engine's log has been looked at for last words. */
  heard: number;
  /** What chance picked for players who did not choose. */
  drawn?: Drawn[];
  /** Who was turned in the night that is ending, for them alone. */
  woke?: Seat[];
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
  /** The voice was on when the last stage ended. */
  aloud?: boolean;
}

export type Seconds = Record<string, number>;
export const secondsFor = (id: string, set: Seconds) => set[id] ?? defaultSeconds(id);

/** Marks what the judge says differently when nobody knows their own role. */
const guessing = (s: GameState) => (s.rules.guessRoles ? { guess: true as const } : {});

/** `roles`: by seat, when they have been dealt already. */
export function newGame(board: string, seed: number, now: number, id: string, roles?: RoleId[]): Game {
  const state = engine.newGame({ board: engineBoard(board), seed, roles });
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
const fall = (g: Game, now: number): Game => ({ ...g, stage: { kind: 'night', night: g.state.round, part: 'fall' }, endsAt: now + PAUSE_MS });

export function move(g: Game, seat: number, m: Move, seconds: Seconds, now: number): Game {
  // A skill named "next" would otherwise end the step for the whole table, whoever sent it.
  if (isFlowAction({ type: m.skill, seat })) throw new RoomError('badRequest');
  if (g.stage.kind !== 'night') return dayAction(g, seat, { type: 'move', ...m }, seconds, now);
  inTime(g, now, m.skill === OPEN_EYES ? 'wake' : 'act');
  const state = apply(g.state, toAction(seat, m));
  // Whoever wakes as the right role learns it at once.
  return m.skill === OPEN_EYES ? withState(g, state) : { ...g, state };
}

/** Picks a skill for the end of the step. The latest pick wins over an earlier one that it rules out, such as the other potion. */
export function choose(g: Game, seat: number, { skill, targets, choice }: Move, now: number): Game {
  inTime(g, now);
  const k = turnOf(g.state, seat, [])?.skills.find((x) => x.skill === skill);
  if (!k || k.team || k.confirm) throw new RoomError('notNow');
  const pick: Move = { skill, targets, ...(choice === undefined ? {} : { choice }) };
  let state = apply(g.state, toAction(seat, pick));
  const others = (g.picks?.[seat] ?? []).filter((m) => {
    const next = m.skill !== skill && use(state, seat, m);
    if (next) state = next;
    return !!next;
  });
  return { ...g, picks: { ...g.picks, [seat]: [...others, pick] } };
}

/** Picks and votes only count when the step ends, so until then they can be removed. */
export function takeBack(g: Game, seat: number, skill: string | undefined, now: number): Game {
  inTime(g, now);
  const turn = turnOf(g.state, seat, []);
  if (!turn) throw new RoomError('notNow');
  const picks = { ...g.picks, [seat]: (g.picks?.[seat] ?? []).filter((m) => skill !== undefined && m.skill !== skill) };
  if (!turn.skills.some((k) => k.team && (skill === undefined || k.skill === skill))) return { ...g, picks };
  const state = structuredClone(g.state);
  for (const votes of Object.values(state.night.teamVotes)) delete votes[seat];
  return { ...g, state, picks };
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
export function timeUp(before: Game, seconds: Seconds, now: number, voice: boolean, aloud = voice): Game {
  const g = { ...before, aloud, ...(voice && { quiet: false }) };
  const { stage, state } = g;
  switch (stage.kind) {
    case 'cards':
    case 'over':
      return g;
    case 'night': {
      if (waiting(g)) return g;
      if (stage.part === 'dawn') return daybreak(g, seconds, now);
      if (stage.part === 'wake') return act(g, stage.step, seconds, now);
      const endsAt = voice || g.quiet ? now + (stage.part === 'act' ? CLOSE_MS : PAUSE_MS) : null;
      if (stage.part !== 'act') return endsAt === null ? { ...g, endsAt } : openStep(g, seconds, now);
      const used = usePicks(g);
      return { ...used, drawn: [...(used.drawn ?? []), ...drawnAtEnd(used.state)], seen: remember(g.seen ?? {}, used.state, g.chat), stage: { ...stage, part: 'close' }, endsAt };
    }
    case 'turnCheck':
      return settle(g, endNight(state, stage.day), seconds, now);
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
      return { ...drawn, record, stage: { ...drawn.stage, start: 'silent' } };
    }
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
  return timeUp(g, seconds, now, true, g.aloud);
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
  // Who voted for whom in an exile vote is not read out, so it stays a while longer.
  const look = stage.kind === 'news' && stage.events.some((e) => e.type === 'exileVote') ? NEWS_VOTE_MS : 0;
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

const NO_ACTIONS: Stage['kind'][] = ['turnCheck', 'news', 'lastWords', 'over'];
export function dayAction(g: Game, seat: Seat, a: DayAction, seconds: Seconds, now: number): Game {
  if (!isDayStage(g.stage) || NO_ACTIONS.includes(g.stage.kind)) throw new RoomError('notNow');
  if (g.endsAt !== null && now >= g.endsAt) throw new RoomError('tooLate');
  if (a.type === 'vote') return vote(g, seat, a.target, now);
  const state = apply(g.state, toDayAction(seat, a));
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
  return { ...write(events), opened: g.opened + 1, told: state.log.length, stage: { kind: 'news', day: dayOf(state), dawn, events }, endsAt: now + NEWS_MS + events.reduce((sum, e) => sum + NEWS_EACH_MS + longer(e, !!g.aloud), 0) };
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
    case 'direction': {
      const { clockwise, counter } = stage.first;
      return { ...stage, first: { clockwise: clockwise === seat ? firstAfter(state, seat, true) : clockwise, counter: counter === seat ? firstAfter(state, seat, false) : counter } };
    }
    case 'over': return { ...stage, mvp: mvp(people(stage.winners), Object.fromEntries(stage.players.map((p) => [p.seat, p.score]))) };
    default: return stage;
  }
}

/** What some news takes to say beyond the usual, measured on the recorded voice. */
function longer(e: PublicEvent, aloud: boolean): number {
  if ('votes' in e) return aloud && e.type === 'sheriffVote' ? Math.max(NEWS_VOTE_MS, e.rows.reduce((sum, r) => sum + NEWS_ROW_MS + NEWS_VOTER_MS * r.voters.length, 0)) : NEWS_VOTE_MS;
  return e.type === 'duel' || e.type === 'badgeTaken' ? 2_000 : 0;
}

function open(g: Game, stage: DayStage, seconds: Seconds, now: number): Game {
  // The first call to vote reads out every candidate.
  const voice = stage.kind === 'sheriffVote' ? Math.max(VOICE_VOTE_MS, 5_500 + 1_100 * stage.candidates.length) : VOICE_MS;
  return { ...record(g, ...opening(g, stage)), stage, ballots: undefined, opened: g.opened + 1, endsAt: stage.kind in daySteps ? now + voice + stageSeconds(stage, seconds) * 1000 : null };
}

const record = (g: Game, ...entries: RecordEntry[]): Game => ({ ...g, record: [...(g.record ?? []), ...entries] });

/** What a stage tells everyone by opening. A stage that goes on after a break tells nothing new. */
function opening(g: Game, stage: DayStage): RecordEntry[] {
  const { day } = stage;
  if (stage.kind === 'exilePk') return [{ day, tied: stage.tied }];
  if (stage.kind === 'speech') return stage.start === 'again' ? [] : [{ day, order: { first: stage.order[0]!, clockwise: stage.clockwise, start: stage.start } }];
  if (stage.kind !== 'campaign') return [];
  if (stage.round === 2) return [{ day, tied: stage.candidates }];
  if (g.record?.some((e) => e.day === day && 'order' in e)) return [];
  return [{ day, order: { first: stage.order[0]!, clockwise: stage.clockwise, start: 'random', ...(stage.resumed && { still: stage.candidates }) } }];
}

function enter(g: Game, seconds: Seconds, now: number): Game {
  const { state } = g;
  if (state.phase.kind === 'night' || state.phase.kind === 'speech') {
    const seats = lastWordsSince(state, g.heard).filter((x) => x !== g.robot?.seat);
    g = { ...g, heard: state.log.length };
    if (seats.length) return open(g, { kind: 'lastWords', day: dayOf(state), seats }, seconds, now);
  }
  if (state.phase.kind === 'night') return fall(g, now);
  const stage = stageOf(g, state);
  if (stage.kind === 'signup' || stage.kind === 'campaign') return open(g, { ...stage, dawn: g.stage.kind === 'night' }, seconds, now);
  if (stage.kind !== 'speech') return open(g, stage, seconds, now);
  const again = g.talked === state.round;
  g = { ...g, talked: state.round };
  return open(g, again ? { ...stage, start: 'again' } : stage, seconds, now);
}

/** The engine counts the coming night as soon as the day is over. */
const dayOf = (s: GameState) => (s.phase.kind === 'night' ? s.round - 1 : s.round);

function withState(g: Game, state: GameState): Game {
  const hands = { ...g.hands };
  for (const { seat, alive } of state.players) {
    if (hands[seat] && (!alive || state.unannounced.includes(seat))) continue;
    const { cards, combos } = engine.hand(state, seat);
    hands[seat] = { cards: cards.map(({ role, copied }) => ({ role, copied })), combos };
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
  s.log.some((e) => e.type === 'selfDestruct' && e.day === night - 1 && s.players[(e.seat as number) - 1]!.role === 'bloodMoon');

/** The players whose step it is use their skills. */
function act(g: Game, step: string, seconds: Seconds, now: number): Game {
  const { night } = g.stage as NightStage;
  const endsAt = now + Math.max(VOICE_MS + secondsFor(timerOf(step, night), seconds) * 1000, SHORTEST_STEP_MS);
  return { ...g, stage: { kind: 'night', night, part: 'act', step, ...guessing(g.state) }, endsAt };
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
    if (happens(step, night) && (!short || WOLF_STEPS.has(step)) && !idle(state, step, night) && (!over || matters(state))) {
      if (!state.rules.guessRoles) return act({ ...g, state }, step, seconds, now);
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

function daybreak(g: Game, seconds: Seconds, now: number): Game {
  const { night } = g.stage as NightStage;
  const state = endNight(g.state, night);
  if (state.phase.kind === 'ended' || !mayDraw(g.state, night)) return settle(g, state, seconds, now);
  // The game itself stays in the night until this is over, or the phones would show the deaths too early.
  const woke = state.players.map((p) => p.seat).filter((x) => engine.turnedTo(state, x) !== null);
  return open({ ...g, woke }, { kind: 'turnCheck', day: night, turns: night === 1 && state.steps.includes('awakened') }, seconds, now);
}

/** Writes down what was picked at random for somebody in a test room. */
export const draw = (g: Game, seat: Seat, { skill, targets, choice }: Move): Game =>
  ({ ...g, drawn: [...(g.drawn ?? []), { seat, night: g.state.round, skill, targets, ...(choice === undefined ? {} : { choice }) }] });

/** In the morning, before anything is announced, each player may see what chance picked for them. Who was turned is shown to the one who did it all night. */
function drawnFor({ stage, drawn = [] }: Game, seat: Seat): DrawnPick[] {
  const night = stage.kind === 'night' ? stage.night : stage.kind === 'turnCheck' ? stage.day : null;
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
    ready: g.ready.length,
    seats: statuses(g.state, board),
    sheriff: g.state.sheriff,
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
    ...told(g.state, seat),
    // Only a mimic changes how a player looks to others.
    mimic: g.state.players[seat - 1]!.disguise,
    order: engine.myTurn(g.state, seat)?.number ?? null,
    armed: engine.armed(g.state, seat)?.team ?? null,
    turned: knowsTurned(g, seat),
    drawn: drawnFor(g, seat),
    ready: g.ready.includes(seat),
    past: pastOf(g.state, g.seen ?? {}, seat),
    turn: turnView(g, seat),
    day: isDayStage(stage) ? dayView(g.state, stage, seat, g.ballots) : null,
  };
}

/** On a board where nobody knows their own role: the next player's, and what came of waking up. */
function told(s: GameState, seat: Seat) {
  const neighbour = engine.neighbour(s, seat);
  const { opened } = s.players[seat - 1]!;
  return neighbour ? { neighbour, ...(opened && { opened }) } : {};
}

/** Turned into a wolf, once that night is over. During the night nobody may see it, not even that player. */
function knowsTurned({ state, stage, woke }: Game, seat: Seat): boolean {
  if (stage.kind === 'turnCheck' && woke?.includes(seat)) return true;
  if (engine.turnedTo(state, seat) === null) return false;
  const when = state.log.find((e) => e.type === 'converted' && e.target === seat)?.night ?? 1;
  return stage.kind !== 'night' || stage.night > when;
}

function turnView({ stage, state, chat, picks }: Game, seat: Seat): TurnView | null {
  if (stage.kind !== 'night') return null;
  // Everyone who has not woken yet is asked the same, whatever their role.
  if (stage.part === 'wake') return engine.mayOpen(state, seat) ? { skills: [], picks: [], used: [], sealed: false, open: true, chat: null } : null;
  const turn = stage.part === 'act' ? turnOf(state, seat, chat) : null;
  return turn && { ...turn, picks: picks?.[seat] ?? [] };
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
