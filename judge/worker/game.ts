import { engine, RuleError, type BoardId, type GameState } from '../engine/src/index.ts';
import { CHAT_MAX, type GameView, type Move, type Stage } from '../shared/protocol.ts';
import { happens, steps } from '../shared/steps.ts';
import { RoomError } from './errors.ts';
import { toAction, turnOf } from './night.ts';

/** Time for the judge to say "Night falls, close your eyes" or "Wolves, close your eyes". */
const PAUSE_MS = 6_000;
/** Time for the judge to finish asking before the countdown reaches the set number of seconds. */
const VOICE_MS = 4_000;
const CHAT_KEEP = 100;

/** One game. Holds every secret, so it never leaves the server; players get `gameView`. */
export interface Game {
  state: GameState;
  stage: Stage;
  endsAt: number | null;
  ready: number[];
  chat: { step: string; seat: number; text: string }[];
}

export type Seconds = Record<string, number>;
export const secondsFor = (id: string, set: Seconds) => set[id] ?? steps[id]!.seconds;

export function newGame(board: string, seed: number): Game {
  return { state: engine.newGame({ board: board as BoardId, seed }), stage: { kind: 'cards' }, endsAt: null, ready: [], chat: [] };
}

export function ready(g: Game, seat: number, now: number): Game {
  if (g.stage.kind !== 'cards') throw new RoomError('notNow');
  const next = { ...g, ready: [...new Set([...g.ready, seat])] };
  return next.ready.length === g.state.players.length ? nightfall(next, now) : next;
}

export function swapCards(g: Game, seat: number): Game {
  if (g.stage.kind !== 'cards') throw new RoomError('notNow');
  return { ...g, state: play(() => engine.apply(g.state, { type: 'arrange', seat, order: [1, 0] })) };
}

/** Ends the look at the cards, even if someone has not confirmed. */
export function nightfall(g: Game, now: number): Game {
  if (g.stage.kind !== 'cards') throw new RoomError('notNow');
  const state = g.state.phase.kind === 'arrange' ? engine.apply(g.state, { type: 'next' }) : g.state;
  return { ...g, state, stage: { kind: 'night', night: state.round, part: 'fall' }, endsAt: now + PAUSE_MS };
}

export function move(g: Game, seat: number, m: Move, now: number): Game {
  if (!acting(g, now)) throw new RoomError('notNow');
  return { ...g, state: play(() => engine.apply(g.state, toAction(seat, m))) };
}

export function chat(g: Game, seat: number, raw: string, now: number): Game {
  const text = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!text || [...text].length > CHAT_MAX) throw new RoomError('badRequest');
  if (!acting(g, now) || !turnOf(g.state, seat, [])?.chat) throw new RoomError('notNow');
  const step = (g.stage as { step: string }).step;
  return { ...g, chat: [...g.chat, { step, seat, text }].slice(-CHAT_KEEP) };
}

/** Moves on when the time of the current stage is up. Every step runs its full time, whoever is alive. */
export function timeUp(g: Game, seconds: Seconds, now: number): Game {
  const { stage } = g;
  if (stage.kind !== 'night') return g;
  if (stage.part !== 'act') return openStep(g, seconds, now);
  const state = engine.apply(g.state, { type: 'next' });
  return { ...g, state, stage: { ...stage, part: 'close' }, endsAt: now + PAUSE_MS };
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
  return { ...g, state, stage: { kind: 'dawn', night }, endsAt: null };
}

export function gameView(g: Game, seat: number | null): GameView {
  const { stage, endsAt } = g;
  return {
    stage,
    endsAt,
    ready: g.ready.length,
    me: seat === null ? null : {
      ...ownCards(g.state, seat),
      ready: g.ready.includes(seat),
      turn: stage.kind === 'night' && stage.part === 'act' ? turnOf(g.state, seat, g.chat) : null,
    },
  };
}

function ownCards(s: GameState, seat: number) {
  const { cards, combos } = engine.hand(s, seat);
  // Only a mimic changes how a player looks to others.
  return { cards, combos, mimic: s.players[seat - 1]!.disguise };
}

const acting = (g: Game, now: number) => g.stage.kind === 'night' && g.stage.part === 'act' && g.endsAt !== null && now < g.endsAt;

function play(run: () => GameState): GameState {
  try {
    return run();
  } catch (e) {
    if (e instanceof RuleError) throw new RoomError('refused');
    throw e;
  }
}
