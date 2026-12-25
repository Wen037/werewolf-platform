import { engine, isDayUsable, isExitUsable, isVerdictUsable, actionOf, content, mvp, type Action, type GameState, type LogEvent, type Role, type RoleName, type Seat, type Skill } from '../engine/src/index.ts';
import { Match } from '../engine/src/core/match.ts';
import { phaseOf } from '../engine/src/core/phases/index.ts';
import { findBoard } from '../shared/boards.ts';
import type { DayView, PublicEvent, RoomAction, SeatStatus, SkillView, Stage, VoteNote, WayOut } from '../shared/protocol.ts';

export type DayStage = Exclude<Stage, { kind: 'cards' | 'night' }>;
export type DayAction = Extract<RoomAction, { type: 'move' | 'signup' | 'withdraw' | 'vote' | 'direction' | 'badge' }>;

export const isDayStage = (s: Stage): s is DayStage => s.kind !== 'cards' && s.kind !== 'night';

/** Shown by the stage itself, so not worth an announcement. */
const QUIET = new Set(['speakingOrder', 'withdraw']);

/** Public events that have not been announced yet. */
export function newsSince(s: GameState, told: number): PublicEvent[] {
  const m = new Match(content, s);
  const events = s.log.slice(told).filter((e) => e.public && !QUIET.has(e.type)).map(toPublic);
  // Who turns out to be shielded was not sent away, so "named to leave" would be wrong. One line says it all.
  const shield = events.findIndex((e, i) => e.type === 'revealed' && e.role === 'phantomKing' && events[i + 1]?.type === 'noExile');
  if (shield >= 0) {
    const from = events[shield - 1]?.type === 'accuse' ? shield - 1 : shield;
    events.splice(from, shield + 2 - from, { ...(events[shield] as Extract<PublicEvent, { type: 'revealed' }>), shielded: true });
  }
  // Whom the detective names turns the card over and leaves, which is one line too.
  const named = events.findIndex((e, i) => { const next = events[i + 1]; return e.type === 'accuse' && next?.type === 'revealed' && next.seat === e.target; });
  if (named >= 0) events.splice(named, 2, { ...(events[named + 1] as Extract<PublicEvent, { type: 'revealed' }>), dead: true });
  return events.flatMap((e): PublicEvent[] => {
    if (e.type === 'cardLost') return [{ ...e, muted: m.muted(e.seat) }];
    if (e.type === 'selfDestruct' && s.election.status === 'suspended') return [e, { type: 'electionPaused' }];
    return [e];
  });
}

/** Somebody left the game since `from`, for all to see. */
export const leftSince = (s: GameState, from: number): boolean =>
  s.log.slice(from).some((raw) => {
    if (!raw.public) return false;
    const e = toPublic(raw);
    const seats = 'seats' in e ? e.seats : 'target' in e ? [e.target] : 'seat' in e ? [e.seat] : [];
    return GONE.has(e.type) && seats.some((x) => s.players[x - 1]!.out);
  });
const GONE = new Set<PublicEvent['type']>(['nightDeaths', 'followed', 'exiled', 'selfDestruct', 'shoot', 'accuse', 'duel']);

/** Somebody left in a night after the first, and it was announced since `from`. */
export const silentNight = (s: GameState, from: number): boolean =>
  s.log.slice(from).some((raw) => {
    const e = toPublic(raw);
    return e.type === 'nightDeaths' && raw.day! > 1 && e.seats.some((x) => s.players[x - 1]!.out);
  });

/**
 * Who has last words for what happened since `from`: everyone who left in the first night, and by day whoever
 * was exiled, named by the detective, shot, taken along, or lost a duel. When a wolf broke off the day, only that
 * wolf and whoever was shot do.
 */
export function lastWordsSince(s: GameState, from: number): Seat[] {
  const events = s.log.slice(from).filter((e) => e.public);
  const broken = events.some((e) => toPublic(e).type === 'selfDestruct');
  const seats = events.flatMap((raw) => {
    const e = toPublic(raw);
    switch (e.type) {
      case 'nightDeaths': return raw.day === 1 && !broken ? e.seats : [];
      case 'selfDestruct':
      case 'exiled': return [e.seat];
      case 'followed': return e.seats;
      case 'accuse': return [e.target];
      case 'shoot': return [e.target, ...tookAlong(s, e.target)];
      case 'duel': return [e.hit ? e.target : e.by];
      default: return [];
    }
  });
  return [...new Set(seats)].filter((x) => s.players[x - 1]!.out && !s.players[x - 1]!.absent);
}

/** All of them are wolves, and everyone just saw it: they broke off the day, lost to the knight, or were named by the detective. Any other wolf gets the same time as the rest, or it would give them away. */
export function wolfWords(s: GameState, from: number, seats: Seat[]): boolean {
  const seen = s.log.slice(from).filter((e) => e.public).flatMap((raw) => {
    const e = toPublic(raw);
    if (e.type === 'selfDestruct') return [e.seat];
    if (e.type === 'duel') return e.hit ? [e.target] : [];
    return e.type === 'revealed' && content.roles[e.role as RoleName].camp === 'wolf' ? [e.seat] : [];
  });
  return seats.length > 0 && seats.every((x) => seen.includes(x));
}

/** Nothing in the log says that somebody left with a player who was shot, but everyone sees it. */
const tookAlong = (s: GameState, seat: Seat): Seat[] =>
  s.deeds.filter((d) => d.kind === 'out' && d.cause === 'lovesick' && d.by === seat && d.day !== undefined).map((d) => d.target);

function toPublic({ public: _p, night: _n, day: _d, ...event }: LogEvent): PublicEvent {
  // The Blood Moon's self-destruct is the same for everyone at the table; its role is a separate event.
  return (event.type === 'bloodMoon' ? { ...event, type: 'selfDestruct' } : event) as unknown as PublicEvent;
}

/** Passes over the exit skills when the board has none, or when everyone knows that they cannot be used. The badge still has to be passed on. */
export function skipExit(s: GameState): GameState {
  if (s.phase.kind !== 'skills' || engine.exitAsked(s) || s.phase.entries.some((e) => e.hasBadge)) return s;
  return engine.apply(s, { type: 'next' });
}

/** Everyone else who is out has shot already. Otherwise the question stays open to all, because a shot cuts their time short. */
function justShot(s: GameState): { named?: number } {
  const last = s.log.findLast((e) => e.public && e.type !== 'cardLost');
  if (last?.type !== 'shoot' || s.phase.kind !== 'skills') return {};
  const seat = last['target'] as Seat;
  const shot = s.log.filter((e) => e.public && e.type === 'shoot').map((e) => e['by']);
  return s.phase.entries.every((e) => e.seat === seat || shot.includes(e.seat)) ? { named: seat } : {};
}

export const firstAfter = (s: GameState, sheriff: Seat, clockwise: boolean) => new Match(content, s).speaking.after(sheriff, clockwise)[0] ?? sheriff;

/** The stage that shows the engine's current phase of the day. */
export function dayStage(s: GameState): DayStage {
  const day = s.round;
  const { phase, speaking } = s;
  const order = () => speaking!.order.filter((x) => !s.players[x - 1]!.out);
  switch (phase.kind) {
    case 'signup':
      return { kind: 'signup', day, dawn: false };
    case 'campaign':
      return {
        kind: 'campaign', day, dawn: false, round: s.election.round, resumed: s.election.selfDestructs > 0,
        order: order(), clockwise: speaking!.clockwise, candidates: s.election.candidates, withdrawn: withdrawnNow(s),
      };
    case 'sheriffVote':
      return { kind: 'sheriffVote', day, round: s.election.round, candidates: s.election.candidates, voters: engine.sheriffVoters(s) };
    case 'skills':
      return { kind: 'exit', day, badge: phase.entries.find((e) => e.hasBadge)?.seat ?? null, keeps: phase.entries.some((e) => e.hasBadge && !s.players[e.seat - 1]!.out), asks: engine.exitAsked(s), ...justShot(s) };
    case 'speech':
      return speaking!.chosenBy !== null
        ? { kind: 'direction', day, sheriff: speaking!.chosenBy, first: { clockwise: firstAfter(s, speaking!.chosenBy, true), counter: firstAfter(s, speaking!.chosenBy, false) } }
        : { kind: 'speech', day, order: order(), clockwise: speaking!.clockwise, start: s.sheriff === null ? 'random' : s.players[s.sheriff - 1]!.absent ? 'absent' : 'chosen', ...(s.rules.guessRoles && { lap: phase.lap ?? 1 }) };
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

/** Where a stage that waits for the host leads. Uses only what the table already knows. */
export function afterTalk(s: GameState, stage: Stage): Stage['kind'] | null {
  switch (stage.kind) {
    case 'campaign': return stage.round === 1 ? 'lastCall' : 'sheriffVote';
    case 'speech': return stage.lap === 1 ? 'speech' : s.verdict && !s.players[s.verdict.seat - 1]!.out ? 'verdict' : 'exileVote';
    case 'exilePk': return 'exileVote';
    case 'lastWords': return s.phase.kind === 'night' ? 'night' : dayStage(s).kind;
    default: return null;
  }
}

/** The engine is still in the campaign: this only gives the judge a moment to ask once more. */
export const lastCall = (s: GameState): DayStage => ({ kind: 'lastCall', day: s.round, candidates: s.election.candidates, withdrawn: withdrawnNow(s) });

/** Who withdrew since the candidates began to talk. */
function withdrawnNow(s: GameState): Seat[] {
  const start = s.log.findLastIndex((e) => e.type === 'speakingOrder');
  return s.log.slice(start + 1).filter((e) => e.type === 'withdraw').map((e) => e['seat'] as Seat);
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

/** Who voted for whom, from public events only. */
export function votesOf(s: GameState): VoteNote[] {
  let sheriff: Seat | null = null;
  return s.log.filter((e) => e.public).flatMap((e): VoteNote[] => {
    switch (e.type) {
      case 'sheriffElected':
      case 'badgeTaken': sheriff = e['seat'] as Seat; return [];
      case 'badgePassed': sheriff = e['target'] as Seat; return [];
      case 'badgeTorn':
      case 'badgeLost': sheriff = null; return [];
      case 'sheriffVote':
      case 'exileVote': return [{ day: e.day!, type: e.type, round: e.round as 1 | 2, votes: e.votes as VoteNote['votes'], rows: e.rows as VoteNote['rows'], sheriff }];
      default: return [];
    }
  });
}

/** The roles on this board that can shoot. The board is public, so this tells nobody anything about the cards. */
function shootersOf(board: string[]): string[] {
  const all = [...new Set(board)].map((id) => ({ id, role: content.roles[id as RoleName] as Role }));
  // Who mimics a shooter can shoot too.
  const copied = all.some(({ role }) => role.mimicGives.some(isExitUsable));
  const mimics = (role: Role) => copied && Object.values(role.night).flat().some((k) => k.id === 'mimic');
  return all.filter(({ role }) => role.skills.some(isExitUsable) || mimics(role)).map(({ id }) => id);
}

/**
 * How each seat left, and the role that everyone at the table can now tell, both from public events only: never
 * from the cards. Whoever is exiled or dies at night stays unknown. `wolf` stands for a wolf of whatever kind.
 */
export function statuses(s: GameState, board: string): SeatStatus[] {
  const { ways, shown } = seenByAll(s, Object.keys(findBoard(board)!.roles));
  return s.players.map((p) => ({
    seat: p.seat,
    out: p.out ? ways[p.seat] ?? 'love' : null,
    absent: p.absent,
    role: shown[p.seat] ?? null,
    // A card lost at night stays secret until the judge has announced it.
    hurt: !p.out && p.lost.length > 0 && !s.unannounced.includes(p.seat),
  }));
}

/** The role that everyone can tell for a seat, on a board with these roles. */
export const publicRoles = (s: GameState, board: string[]): Record<Seat, string> => seenByAll(s, board).shown;

function seenByAll(s: GameState, board: string[]): { ways: Record<Seat, WayOut>; shown: Record<Seat, string> } {
  const ways: Record<Seat, WayOut> = {};
  const shown: Record<Seat, string> = {};
  const wolf = (x: Seat) => { shown[x] ??= 'wolf'; };
  const shooters = shootersOf(board);
  for (const event of s.log) {
    if (!event.public) continue;
    const e = toPublic(event);
    if (e.type === 'nightDeaths') for (const x of e.seats) ways[x] = 'night';
    else if (e.type === 'followed') {
      for (const x of e.seats) ways[x] = 'love';
      // Only the Wolf Beauty takes somebody along when sent away.
      const from = s.log.slice(0, s.log.indexOf(event)).findLast((x) => x.public && (x.type === 'exiled' || x.type === 'accuse'));
      if (from) shown[(from.type === 'exiled' ? from.seat : from.target) as Seat] = 'wolfBeauty';
    } else if (e.type === 'exiled') ways[e.seat] = 'exile';
    else if (e.type === 'selfDestruct') { ways[e.seat] = 'boom'; wolf(e.seat); }
    else if (e.type === 'duel') {
      ways[e.hit ? e.target : e.by] = 'duel';
      shown[e.by] = 'knight';
      if (e.hit) wolf(e.target);
    } else if (e.type === 'shoot') {
      ways[e.target] = 'shot';
      if (shooters.length === 1) shown[e.by] = shooters[0]!;
    } else if (e.type === 'accuse') { ways[e.target] = 'named'; shown[e.by] = 'detective'; }
    else if (e.type === 'revealed') shown[e.seat] = e.role;
    else if (e.type === 'idiotRevealed') shown[e.seat] = 'idiot';
    else if (e.type === 'standIn') shown[e.seat] = 'scapegoat';
  }
  // Nothing in the log says that somebody left with a player who was shot, but everyone sees it.
  const shots = s.log.filter((x) => x.public && x.type === 'shoot');
  if (shots.length === 1 && s.players.some((p) => p.out && !ways[p.seat])) shown[shots[0]!.target as Seat] = 'wolfBeauty';
  return { ways, shown };
}

/** What one player may do now. Add a field here only if that player may know it. */
export function dayView(s: GameState, stage: DayStage, seat: Seat, ballots: Record<Seat, Seat | null> = {}): DayView {
  const view: DayView = { skills: [] };
  if (stage.kind === 'turnCheck' || stage.kind === 'news' || stage.kind === 'lastWords' || stage.kind === 'over') return view;
  const { phase } = s;
  if (phase.kind === 'signup') view.signedUp = phase.answers[seat];
  if ((stage.kind === 'sheriffVote' || stage.kind === 'exileVote') && seat in ballots) view.vote = ballots[seat];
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
  const show = (k: Skill, target: boolean): SkillView => ({ skill: actionOf(k), pick: target ? 1 : 0, seats: target ? others : [], choices: [], team: false, required: false, confirm: true });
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
