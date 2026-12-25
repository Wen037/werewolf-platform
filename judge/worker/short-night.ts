import { content, engine, type CampId, type GameState, type Role, type Seat } from '../engine/src/index.ts';
import { steps as stepInfo } from '../shared/steps.ts';
import { mimics, publicRoles } from './day.ts';
import { TELLS, toAction, turnOf } from './night.ts';

const roleOf = (id: string): Role => (content.roles as Record<string, Role>)[id]!;

/** Never idle by role: another wolf may hold the knife, and the Merchant's gift is used by someone else. */
const ALWAYS = ['wolves', 'lucky'];
/** These two can keep the dancer from dancing, so nobody at the table can count who has danced. */
const STOPS_DANCE = ['nightmare', 'bloodMoon'];
const DANCERS = 3;

/**
 * Everyone at the table can tell that nobody has anything to do in this step, so the judge leaves it out.
 * Uses the public events and the board alone, never the cards: a step left out for any other reason would give a role away.
 */
export function idle(s: GameState, id: string, night: number): boolean {
  const step = s.turns[id]?.step ?? id;
  const board = s.players.flatMap((p) => [...p.lost, ...p.cards]).map((c) => c.role);
  // The table expects the Hunter to be called every night with a Nightmare around, so that goes on whatever happened.
  // With two cards each, whoever showed a card may hold the same one again.
  if (ALWAYS.includes(step) || (step === 'hunter' && board.includes('nightmare')) || board.length > s.players.length) return false;
  const shown = publicRoles(s, board);
  const yesterday = (type: string) => s.log.find((e) => e.public && e.type === type && e.day === night - 1);

  const holders = board.filter((r) => step in roleOf(r).night);
  // Whoever mimicked somebody shows that role, so a card that was shown may not be the real one.
  const mimicked = board.some((r) => mimics(roleOf(r)));
  const known = mimicked ? [] : s.players.filter((p) => holders.includes(shown[p.seat]!));
  // The Phantom Wolf only shows its card when it leaves or when its one shield is used up.
  if (holders.length > 0 && known.length === holders.length && (step === 'phantomKing' || known.every((p) => p.out))) return true;

  switch (step) {
    case 'gravekeeper': return !yesterday('exiled');
    case 'dog': {
      const named = yesterday('accuse');
      return !named || !s.players[(named.target as Seat) - 1]!.out;
    }
    // Everyone dances once at most, three each night from the second on.
    case 'dancer': return !board.some((r) => STOPS_DANCE.includes(r)) && s.players.length - DANCERS * (night - stepInfo.dancer!.nights!.from!) < DANCERS;
    // The mask only counts in the dance.
    case 'masker': return !mimicked && idle(s, 'dancer', night);
    default: return false;
  }
}

/** With one of these, looking at somebody can send them away. */
const DEADLY_CHECKS = ['pureLady', 'wolfWitch', 'curseFox'];
/** A check may send somebody away on this board. */
export const checksKill = (s: GameState): boolean => s.players.some((p) => [...p.lost, ...p.cards].some((c) => DEADLY_CHECKS.includes(c.role)));

/** What living players can do in the current step that changes who leaves or who scores. Looking at somebody mostly does not. */
const deeds = (s: GameState) =>
  s.players.flatMap(({ seat }) => (turnOf(s, seat, [])?.skills ?? []).filter((k) => !k.team && (!TELLS.has(k.skill) || (k.skill === 'check' && checksKill(s)))).map((k) => ({ seat, k })));
export const matters = (s: GameState): boolean => deeds(s).length > 0;

export function endNight(state: GameState, night: number): GameState {
  while (state.phase.kind === 'night' && state.round === night) state = engine.apply(state, { type: 'next' });
  return state;
}

/**
 * The wolves have acted, somebody has won, and nothing that anyone can still do tonight changes that.
 * Never in the first night: the election still takes place, so nobody may notice.
 * Until then the night has to go on as usual: the witch may yet save the victim, and a step left out would tell the table who is gone.
 */
export function decided(s: GameState): boolean {
  const { round } = s;
  // Anyone may still wake up as the wrong role and leave.
  if (s.rules.guessRoles) return false;
  if (round === 1 || s.phase.kind !== 'night' || s.steps.indexOf('wolves') >= s.phase.step) return false;
  const winner = (x: GameState): CampId | null => endNight(x, round).winner;
  const won = winner(s);
  if (won === null) return false;
  for (let at = s; at.phase.kind === 'night' && at.round === round; at = engine.apply(at, { type: 'next' })) {
    for (const { seat, k } of deeds(at)) {
      // Nobody picks more than one player after the wolves.
      for (const targets of k.pick ? k.seats.map((x) => [x]) : [[]]) {
        if (winner(engine.apply(at, toAction(seat, { skill: k.skill, targets }))) !== won) return false;
      }
    }
  }
  return true;
}
