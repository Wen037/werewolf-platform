import { engine, isDayUsable, isExitUsable, isVerdictUsable, actionOf, content, mvp, type Action, type GameState, type LogEvent, type Seat, type Skill } from '../engine/src/index.ts';
import { Match } from '../engine/src/core/match.ts';
import { phaseOf } from '../engine/src/core/phases/index.ts';
import type { DayView, PublicEvent, RoomAction, SeatStatus, SkillView, Stage, WayOut } from '../shared/protocol.ts';

export type DayStage = Exclude<Stage, { kind: 'cards' | 'night' }>;
export type DayAction = Extract<RoomAction, { type: 'move' | 'signup' | 'withdraw' | 'vote' | 'direction' | 'badge' }>;

export const isDayStage = (s: Stage): s is DayStage => s.kind !== 'cards' && s.kind !== 'night';

/** Shown by the stage itself, so not worth an announcement. */
const QUIET = new Set(['speakingOrder', 'withdraw']);

/** Public events that have not been announced yet. */
export const newsSince = (s: GameState, told: number): PublicEvent[] =>
  s.log.slice(told).filter((e) => e.public && !QUIET.has(e.type)).map(toPublic);

function toPublic({ public: _p, night: _n, day: _d, ...event }: LogEvent): PublicEvent {
  // The Blood Moon's self-destruct is the same for everyone at the table; its role is a separate event.
  return (event.type === 'bloodMoon' ? { ...event, type: 'selfDestruct' } : event) as unknown as PublicEvent;
}

/** The stage that shows the engine's current phase of the day. */
export function dayStage(s: GameState): DayStage {
  const day = s.round;
  const { phase, speaking } = s;
  const order = () => speaking!.order.filter((x) => !s.players[x - 1]!.out);
  switch (phase.kind) {
    case 'signup':
      return { kind: 'signup', day };
    case 'campaign':
      return { kind: 'campaign', day, order: order(), clockwise: speaking!.clockwise, candidates: s.election.candidates };
    case 'sheriffVote':
      return { kind: 'sheriffVote', day, candidates: s.election.candidates, voters: engine.sheriffVoters(s) };
    case 'skills':
      return { kind: 'exit', day, badge: phase.entries.find((e) => e.hasBadge)?.seat ?? null };
    case 'speech':
      return speaking!.chosenBy !== null
        ? { kind: 'direction', day, sheriff: speaking!.chosenBy }
        : { kind: 'speech', day, order: order(), clockwise: speaking!.clockwise };
    case 'verdict':
      return { kind: 'verdict', day, seat: phase.seat };
    case 'exileVote':
      return { kind: 'exileVote', day, round: phase.round, candidates: phase.candidates, voters: phase.voters };
    case 'exilePk':
      return { kind: 'exilePk', day, tied: phase.tied };
    case 'ended':
      return over(s);
    default:
      throw new Error(`Not a day phase: ${phase.kind}`);
  }
}

function over(s: GameState): DayStage {
  const scores = engine.score(s);
  return {
    kind: 'over',
    day: s.round,
    winner: s.winner!,
    winners: s.winners,
    players: scores.map(({ seat, total, items }) => ({
      seat,
      roles: [...s.players[seat - 1]!.lost, ...s.players[seat - 1]!.cards].map((c) => c.role),
      score: total,
      items: items.map(({ key, points }) => ({ key, points })),
    })),
    mvp: mvp(s.winners, Object.fromEntries(scores.map((x) => [x.seat, x.total]))),
  };
}

/** How each seat left, from public events only. Whoever left with somebody else has no event of their own. */
export function statuses(s: GameState): SeatStatus[] {
  const ways: Record<Seat, WayOut> = {};
  const shown: Record<Seat, string> = {};
  for (const event of s.log) {
    if (!event.public) continue;
    const e = toPublic(event);
    if (e.type === 'nightDeaths') for (const x of e.seats) ways[x] = 'night';
    else if (e.type === 'followed') for (const x of e.seats) ways[x] = 'love';
    else if (e.type === 'exiled') ways[e.seat] = 'exile';
    else if (e.type === 'selfDestruct') ways[e.seat] = 'boom';
    else if (e.type === 'duel') ways[e.hit ? e.target : e.by] = 'duel';
    else if (e.type === 'shoot') ways[e.target] = 'shot';
    else if (e.type === 'accuse') ways[e.target] = 'named';
    else if (e.type === 'revealed') shown[e.seat] = e.role;
    else if (e.type === 'idiotRevealed') shown[e.seat] = 'idiot';
  }
  return s.players.map((p) => ({
    seat: p.seat,
    out: p.out ? ways[p.seat] ?? 'love' : null,
    absent: p.absent,
    role: shown[p.seat] ?? null,
    // A card lost at night stays secret until the judge has announced it.
    hurt: !p.out && p.lost.length > 0 && !s.unannounced.includes(p.seat),
  }));
}

/** What one player may do now. Add a field here only if that player may know it. */
export function dayView(s: GameState, stage: DayStage, seat: Seat): DayView {
  const view: DayView = { skills: [] };
  if (stage.kind === 'turnCheck') return { ...view, turned: engine.turnedTo(s, seat) !== null };
  if (stage.kind === 'news' || stage.kind === 'lastWords' || stage.kind === 'over') return view;
  const { phase } = s;
  if (phase.kind === 'signup') view.signedUp = phase.answers[seat];
  if ((phase.kind === 'sheriffVote' || phase.kind === 'exileVote') && seat in phase.votes) view.vote = phase.votes[seat];
  if (phase.kind === 'skills' && phase.entries.some((e) => e.seat === seat && e.hasBadge)) {
    const m = new Match(content, s);
    view.badge = m.present().filter((x) => m.can(x, 'badge'));
  }
  view.skills = daySkills(s, seat);
  const blocked = engine.exitStatus(s, seat)?.blocked;
  if (blocked?.length) view.blocked = blocked;
  return view;
}

function daySkills(s: GameState, seat: Seat): SkillView[] {
  const m = new Match(content, s);
  const { phase } = s;
  if (m.at(seat).absent) return [];
  const others = m.present().filter((x) => x !== seat);
  const show = (k: Skill, target: boolean): SkillView => ({ skill: actionOf(k), pick: target ? 1 : 0, seats: target ? others : [], choices: [], team: false, required: false });
  if (phase.kind === 'skills') {
    return phase.entries.filter((e) => e.seat === seat).flatMap((e) => e.skills.map((id) => m.skill(id))).filter(isExitUsable).map((k) => show(k, true));
  }
  if (phase.kind === 'verdict') return phase.seat === seat ? [m.skill(phase.skill)].filter(isVerdictUsable).map((k) => show(k, true)) : [];
  const { window } = phaseOf(phase);
  if (!window || m.at(seat).out) return [];
  return m.skillsOf(seat).filter(isDayUsable)
    .filter((k) => k.windows.includes(window) && !k.dayRefusal(m.context, seat))
    // After the detective steps forward nobody can break off the day.
    .filter((k) => k.needsTarget || !s.verdict)
    .map((k) => show(k, k.needsTarget));
}

export function toDayAction(seat: Seat, a: DayAction): Action {
  if (a.type === 'move') return { type: a.skill, seat, target: a.targets[0] ?? null };
  return { ...a, seat };
}
