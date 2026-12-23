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
  /** When these cards were dealt, to tell this game from the next one. */
  deal?: number;
  /** The players chose to go on without the voice. */
  quiet?: boolean;
}

export type Seconds = Record<string, number>;
export const secondsFor = (id: string, set: Seconds) => set[id] ?? steps[id]!.seconds;

export function newGame(board: string, seed: number, now: number): Game {
  return { state: engine.newGame({ board: board as BoardId, seed }), stage: { kind: 'cards' }, endsAt: null, ready: [], chat: [], deal: now };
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
  inTime(g, now);
  return { ...g, state: play(() => engine.apply(g.state, toAction(seat, m))) };
}

/** A vote only counts when the step ends, so until then it can be removed. */
export function takeBack(g: Game, seat: number, now: number): Game {
  inTime(g, now);
  const skill = turnOf(g.state, seat, [])?.skills.find((k) => k.team);
  if (!skill) throw new RoomError('notNow');
  const state = structuredClone(g.state);
  for (const votes of Object.values(state.night.teamVotes)) delete votes[seat];
  return { ...g, state };
}

export function chat(g: Game, seat: number, raw: string, now: number): Game {
  const text = raw.replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!text || [...text].length > CHAT_MAX) throw new RoomError('badRequest');
  inTime(g, now);
  if (!turnOf(g.state, seat, [])?.chat) throw new RoomError('notNow');
  const step = (g.stage as { step: string }).step;
  return { ...g, chat: [...g.chat, { step, seat, text }].slice(-CHAT_KEEP) };
}

/**
 * Moves on when the time of the current stage is up. Every step runs its full time, whoever is alive or connected.
 * Without the voice nobody knows whose turn it is, so the night then waits between two steps.
 * That depends on the voice alone, so it says nothing about any player.
 */
export function timeUp(before: Game, seconds: Seconds, now: number, voice: boolean): Game {
  const g = voice ? { ...before, quiet: false } : before;
  const { stage } = g;
  if (stage.kind !== 'night' || waiting(g)) return g;
  const endsAt = voice || g.quiet ? now + PAUSE_MS : null;
  if (stage.part !== 'act') return endsAt === null ? { ...g, endsAt } : openStep(g, seconds, now);
  const state = engine.apply(g.state, { type: 'next' });
  return { ...g, state, stage: { ...stage, part: 'close' }, endsAt };
}

/** The night has stopped between two steps until the voice is back. */
export const waiting = (g: Game) => g.stage.kind === 'night' && g.endsAt === null;

/** Gives the voice time to say the last line again, then goes on. */
export function carryOn(g: Game, now: number, quiet: boolean): Game {
  if (!waiting(g)) throw new RoomError('notNow');
  return { ...g, quiet, endsAt: now + PAUSE_MS };
}

/** The same for everyone, and different for every stage of every deal. */
export function momentOf(g: Game | null): string {
  if (!g) return '';
  const { kind, night = 0, part = '', step = '' } = g.stage as { kind: string; night?: number; part?: string; step?: string };
  return [g.deal ?? 0, kind, night, part, step].join(':');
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
    at: momentOf(g),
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

function inTime(g: Game, now: number) {
  if (g.stage.kind !== 'night' || g.stage.part !== 'act') throw new RoomError('notNow');
  if (g.endsAt === null || now >= g.endsAt) throw new RoomError('tooLate');
}

function play(run: () => GameState): GameState {
  try {
    return run();
  } catch (e) {
    if (e instanceof RuleError) throw new RoomError('refused');
    throw e;
  }
}
