import { engine, RuleError, type Action, type BoardId, type GameState, type Seat } from '../engine/src/index.ts';
import { CHAT_MAX, type CardView, type GameView, type Move, type Stage } from '../shared/protocol.ts';
import { daySteps, defaultSeconds, happens } from '../shared/steps.ts';
import { dayStage, dayView, isDayStage, newsSince, statuses, toDayAction, type DayAction, type DayStage } from './day.ts';
import { RoomError } from './errors.ts';
import { toAction, turnOf } from './night.ts';

/** Time for the judge to say "Night falls, close your eyes" or "Wolves, close your eyes". */
const PAUSE_MS = 6_000;
/** Time for the judge to finish asking before the countdown reaches the set number of seconds. */
const VOICE_MS = 4_000;
/** Time for the judge to read out the news: some for opening, and more for each event. */
const NEWS_MS = 5_000;
const NEWS_EACH_MS = 3_000;
const CHAT_KEEP = 100;

interface Hand { cards: CardView[]; combos: string[] }

/** One game. Holds every secret, so it never leaves the server; players get `gameView`. */
export interface Game {
  state: GameState;
  stage: Stage;
  endsAt: number | null;
  ready: number[];
  chat: { step: string; seat: number; text: string }[];
  /** How much of the engine's log has been announced. */
  told: number;
  /**
   * What each player sees as their own cards. A loss during the night is not copied here until it has been
   * announced; otherwise a player's own phone would give it away while they run for sheriff.
   */
  hands: Record<Seat, Hand>;
}

export type Seconds = Record<string, number>;
export const secondsFor = (id: string, set: Seconds) => set[id] ?? defaultSeconds(id);

export function newGame(board: string, seed: number): Game {
  const state = engine.newGame({ board: board as BoardId, seed });
  return withState({ state, stage: { kind: 'cards' }, endsAt: null, ready: [], chat: [], told: 0, hands: {} }, state);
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

/** Ends the look at the cards, even if someone has not confirmed. */
export function nightfall(g: Game, now: number): Game {
  if (g.stage.kind !== 'cards') throw new RoomError('notNow');
  const state = g.state.phase.kind === 'arrange' ? engine.apply(g.state, { type: 'next' }) : g.state;
  return fall({ ...g, state }, now);
}
const fall = (g: Game, now: number): Game => ({ ...g, stage: { kind: 'night', night: g.state.round, part: 'fall' }, endsAt: now + PAUSE_MS });

export function move(g: Game, seat: number, m: Move, seconds: Seconds, now: number): Game {
  if (g.stage.kind !== 'night') return dayAction(g, seat, { type: 'move', ...m }, seconds, now);
  if (!acting(g, now)) throw new RoomError('notNow');
  return { ...g, state: apply(g.state, toAction(seat, m)) };
}

export function chat(g: Game, seat: number, raw: string, now: number): Game {
  const text = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!text || [...text].length > CHAT_MAX) throw new RoomError('badRequest');
  if (!acting(g, now) || !turnOf(g.state, seat, [])?.chat) throw new RoomError('notNow');
  const step = (g.stage as { step: string }).step;
  return { ...g, chat: [...g.chat, { step, seat, text }].slice(-CHAT_KEEP) };
}

/** Moves on when the time of the current stage is up. At night every step runs its full time, whoever is alive. */
export function timeUp(g: Game, seconds: Seconds, now: number): Game {
  const { stage, state } = g;
  switch (stage.kind) {
    case 'cards':
    case 'over':
      return g;
    case 'night':
      if (stage.part !== 'act') return openStep(g, seconds, now);
      return { ...g, state: engine.apply(state, { type: 'next' }), stage: { ...stage, part: 'close' }, endsAt: now + PAUSE_MS };
    case 'news':
    case 'turnCheck':
    case 'lastWords':
      return enter(g, seconds, now);
    case 'direction':
      // The sheriff did not choose, so the order drawn at random stands.
      return settle(g, engine.apply(state, { type: 'direction', seat: stage.sheriff, clockwise: state.speaking!.clockwise }), seconds, now);
    default:
      return settle(g, engine.apply(state, { type: 'next' }), seconds, now);
  }
}

/** The host ends a stage that waits for people to finish talking. */
export function next(g: Game, seconds: Seconds, now: number): Game {
  if (!isDayStage(g.stage) || g.stage.kind === 'over' || g.endsAt !== null) throw new RoomError('notNow');
  return timeUp(g, seconds, now);
}

const NO_ACTIONS: Stage['kind'][] = ['turnCheck', 'news', 'lastWords', 'over'];
export function dayAction(g: Game, seat: Seat, a: DayAction, seconds: Seconds, now: number): Game {
  if (!isDayStage(g.stage) || NO_ACTIONS.includes(g.stage.kind) || (g.endsAt !== null && now >= g.endsAt)) throw new RoomError('notNow');
  const state = apply(g.state, toDayAction(seat, a));
  // Passing the badge must not cut short the time others have for their exit skills. It is announced at the end.
  const news = newsSince(state, g.told).filter((e) => !(g.stage.kind === 'exit' && (e.type === 'badgePassed' || e.type === 'badgeTorn')));
  if (news.length || state.phase.kind === 'night') return settle(g, state, seconds, now);
  const stage = dayStage(state);
  return stage.kind === g.stage.kind ? { ...withState(g, state), stage } : settle(g, state, seconds, now);
}

/** After a change by day: first the judge says what happened, then the next stage opens. */
function settle(g: Game, state: GameState, seconds: Seconds, now: number): Game {
  const after = withState(g, state);
  const events = newsSince(state, g.told);
  if (!events.length) return enter(after, seconds, now);
  return { ...after, told: state.log.length, stage: { kind: 'news', day: dayOf(state), events }, endsAt: now + NEWS_MS + NEWS_EACH_MS * events.length };
}

function enter(g: Game, seconds: Seconds, now: number): Game {
  const { state } = g;
  const open = (stage: DayStage): Game => {
    const timed = stage.kind in daySteps;
    return { ...g, stage, endsAt: timed ? now + VOICE_MS + secondsFor(stage.kind, seconds) * 1000 : null };
  };
  if (state.phase.kind === 'night') {
    const last = g.stage.kind !== 'lastWords' && state.exiledToday;
    return last ? open({ kind: 'lastWords', day: dayOf(state), seat: last }) : fall(g, now);
  }
  if (state.phase.kind === 'signup' && g.stage.kind !== 'turnCheck' && state.steps.includes('awakened')) return open({ kind: 'turnCheck', day: state.round });
  return open(dayStage(state));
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

function openStep(g: Game, seconds: Seconds, now: number): Game {
  const { night } = g.stage as { night: number };
  let { state } = g;
  while (state.phase.kind === 'night' && state.round === night) {
    const step = state.steps[state.phase.step]!;
    if (happens(step, night)) {
      const endsAt = now + VOICE_MS + secondsFor(step, seconds) * 1000;
      return { ...g, state, stage: { kind: 'night', night, part: 'act', step }, endsAt };
    }
    state = engine.apply(state, { type: 'next' });
  }
  return settle(g, state, seconds, now);
}

export function gameView(g: Game, seat: number | null): GameView {
  const { stage, endsAt } = g;
  return {
    stage,
    endsAt,
    ready: g.ready.length,
    seats: statuses(g.state),
    sheriff: g.state.sheriff,
    me: seat === null ? null : {
      ...g.hands[seat]!,
      ready: g.ready.includes(seat),
      turn: stage.kind === 'night' && stage.part === 'act' ? turnOf(g.state, seat, g.chat) : null,
      day: isDayStage(stage) ? dayView(g.state, stage, seat) : null,
    },
  };
}

const acting = (g: Game, now: number) => g.stage.kind === 'night' && g.stage.part === 'act' && g.endsAt !== null && now < g.endsAt;

function apply(state: GameState, a: Action): GameState {
  try {
    return engine.apply(state, a);
  } catch (e) {
    if (e instanceof RuleError) throw new RoomError('refused');
    throw e;
  }
}
