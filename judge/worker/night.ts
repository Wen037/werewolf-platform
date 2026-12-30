import { content, type GameState, type SkillAction } from '../engine/src/index.ts';
import { actionOf, isNightUsable, isTeamUsable, NightSkill, type Skill } from '../engine/src/contract/index.ts';
import { Match } from '../engine/src/core/match.ts';
import { engine } from '../engine/src/index.ts';
import type { ChatText, Move, SkillView, TurnView } from '../shared/protocol.ts';

/** These tell the player something at once, so they are used when confirmed and cannot be changed. */
export const TELLS = new Set(['check', 'peek', 'mimic', 'pickCard']);

export interface ChatLine extends ChatText { step: string; night: number }

/**
 * Turns the engine's state into what one player may see on their turn.
 * Returns null for everyone whose turn it is not. Add a field here only if that player may know it.
 */
export function turnOf(s: GameState, seat: number, chat: ChatLine[]): TurnView | null {
  const info = engine.nightInfo(s, seat);
  if (!info || s.phase.kind !== 'night') return null;
  const step = s.steps[s.phase.step]!;
  const m = new Match(content, s);
  const mine = m.skillsAt(seat, step);

  const turn: TurnView = {
    picks: [],
    skills: mine.flatMap((k) => skillView(m, seat, k) ?? []),
    used: mine.filter((k) => !isTeamUsable(k)).flatMap((k) => {
      const u = m.context.usage(seat, k.id);
      if (u.lastRound !== s.round) return [];
      const choice = s.log.findLast((e) => e.type === actionOf(k) && e.by === seat && e.night === s.round)?.choice;
      return [{ skill: actionOf(k), targets: u.last, ...(typeof choice === 'string' && { choice }) }];
    }),
    sealed: info.sealed === true,
    chat: 'teammates' in info || 'babies' in info ? chat.filter((c) => c.step === step && c.night === s.round).map(({ seat, text, robot }) => ({ seat, text, ...(robot && { robot }) })) : null,
  };
  if ('teammates' in info) {
    turn.teammates = info.teammates as number[];
    // A turned player is a plain wolf to the pack: what they were before is not told.
    turn.packRoles = Object.fromEntries(turn.teammates.map((x) => {
      return [x, m.context.roleOf(x).camp === 'wolf' ? m.at(x).role : 'wolf'];
    }));
    // The pack knows who the Raven Claw is before he joins.
    for (const x of (info.raven ?? []) as number[]) turn.packRoles[x] = m.at(x).role;
    turn.votes = info.votes as Record<number, number | null>;
  }
  if ('mist' in info) turn.mist = (info.mist as number[]).toSorted((a, b) => a - b);
  if (info.early === true) turn.early = true;
  if (typeof info.lastCard === 'string') turn.lastCard = info.lastCard;
  if (info.worked === true) turn.worked = true;
  if ('knives' in info) {
    turn.knives = info.knives as number[] | null;
    turn.potions = { save: m.context.usage(seat, 'save').times === 0, poison: info.poison === true };
  }
  if ('checked' in info) turn.checked = (info.checked as { seat: number; result: string }[]).map(({ seat, result }) => ({ seat, result }));
  if ('babies' in info) turn.babies = info.babies as number[];
  if (info.feared === false) turn.feared = false;
  if ('lucky' in info) turn.lucky = info.lucky as string | null;
  if ('gift' in info) turn.gift = info.gift as string | null;
  if (typeof info.dreamt === 'number' && m.at(info.dreamt).alive) turn.dreamt = info.dreamt;
  if ('exiled' in info) turn.exiled = info.exiled === null ? null : { seat: info.exiled as number, camp: info.side as string };
  const peek = s.log.findLast((e) => e.type === 'peek' && e.by === seat && e.night === s.round);
  if (peek && mine.some((k) => k.id === 'peek')) turn.dancing = { seat: peek.target as number, yes: peek.result === true };
  return turn;
}

function skillView(m: Match, seat: number, k: Skill): SkillView | null {
  const living = m.living().map((p) => p.seat);
  if (isTeamUsable(k)) {
    const step = m.s.phase.kind === 'night' ? m.s.steps[m.s.phase.step]! : '';
    const team = living.filter((x) => m.skillsAt(x, step).includes(k));
    if (k.teamRefusal(m.context, team)) return null;
    const seats = living.filter((x) => !k.refusesTarget(m.context, x));
    return { skill: actionOf(k), pick: 1, seats, choices: [], team: true, required: false, confirm: false };
  }
  if (!isNightUsable(k) || !(k instanceof NightSkill)) return null;
  if (m.context.usage(seat, k.id).lastRound === m.s.round || k.refusal(m.context, seat)) return null;
  const seats = k.pick ? living.filter((x) => !k.refusesTarget(m.context, seat, x)) : [];
  if (seats.length < k.pick) return null;
  return { skill: actionOf(k), pick: k.pick, seats, choices: [...k.choicesFor(m.context, seat)], team: false, required: k.mustUse(m.context, seat), confirm: TELLS.has(actionOf(k)) };
}

export function toAction(seat: number, { skill, targets, choice }: Move): SkillAction {
  const target = targets.length > 1 ? { targets } : { target: targets[0] ?? null };
  return { type: skill, seat, ...target, ...(choice === undefined ? {} : { choice }) };
}
