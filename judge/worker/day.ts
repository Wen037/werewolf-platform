import { engine, isDayUsable, isExitUsable, isVerdictUsable, actionOf, content, mvp, type Action, type GameState, type LogEvent, type Role, type RoleName, type Seat, type Skill } from '../engine/src/index.ts';
import { Match } from '../engine/src/core/match.ts';
import { phaseOf } from '../engine/src/core/phases/index.ts';
import { findBoard } from '../shared/boards.ts';
import type { DayView, Move, PublicEvent, RoomAction, SeatStatus, SkillView, Stage, VoteNote, WayOut } from '../shared/protocol.ts';

export type DayStage = Exclude<Stage, { kind: 'cards' | 'night' | 'manual' }>;
export type DayAction = Extract<RoomAction, { type: 'move' | 'signup' | 'withdraw' | 'vote' | 'direction' | 'badge' }>;

export const isDayStage = (s: Stage): s is DayStage => s.kind !== 'cards' && s.kind !== 'night' && s.kind !== 'manual';

/** Shown by the stage itself, so not worth an announcement. */
const QUIET = new Set(['speakingOrder', 'withdraw']);

/** Public events that have not been announced yet. */
export function newsSince(s: GameState, told: number): PublicEvent[] {
  const m = new Match(content, s);
  const events = s.log.slice(told).filter((e) => e.public && !QUIET.has(e.type)).map((e): PublicEvent => {
    const seat = heldExile(s, e);
    return seat === null ? toPublic(e) : { type: 'exileHeld', seat };
  });
  // Who turns out to be shielded was not sent away, so "named to leave" would be wrong. One line says it all.
  const shield = events.findIndex((e, i) => e.type === 'revealed' && e.role === 'phantomKing' && events[i + 1]?.type === 'noExile');
  if (shield >= 0) {
    const from = events[shield - 1]?.type === 'accuse' ? shield - 1 : shield;
    events.splice(from, shield + 2 - from, { ...(events[shield] as Extract<PublicEvent, { type: 'revealed' }>), shielded: true });
  }
  // Whom the detective names turns the card over and leaves, which is one line too.
  const named = events.findIndex((e, i) => { const next = events[i + 1]; return e.type === 'accuse' && next?.type === 'revealed' && next.seat === e.target && m.at(e.target).out; });
  if (named >= 0) events.splice(named, 2, { ...(events[named + 1] as Extract<PublicEvent, { type: 'revealed' }>), dead: true });
  // The Masked Man turns the card over and leaves, which is one line too.
  for (const [i, e] of events.entries()) {
    const next = events[i + 1];
    if (e.type === 'revealed' && next?.type === 'woundedLeaves' && next.seat === e.seat) events.splice(i, 2, { ...e, dead: true });
  }
  // The White Cat turns the card over because of what is said next.
  for (const [i, e] of events.entries()) {
    const next = events[i + 1];
    if (e.type === 'catRevealed' && next && 'target' in next && next.target === e.seat) events.splice(i, 2, next, e);
  }
  return events.flatMap((e): PublicEvent[] => {
    const hit = e.type === 'shoot' || e.type === 'take' || e.type === 'accuse' ? e.target : e.type === 'duel' ? (e.hit ? e.target : e.by) : null;
    if (hit !== null && stood(m, hit, events)) return [e.type === 'duel' ? { ...e, held: true } : e, { type: 'stayed', seat: hit }];
    if (e.type === (events.some((x) => x.type === 'take') ? 'take' : 'selfDestruct') && s.election.status === 'suspended') return [e, { type: 'electionPaused' }];
    return [e];
  });
}

/** Who was voted out but is protected, when `e` says that nobody left. A clear vote right before it can mean nothing else. */
function heldExile(s: GameState, e: LogEvent): Seat | null {
  if (e.type !== 'noExile') return null;
  const vote = s.log.slice(0, s.log.indexOf(e)).findLast((x) => x.public);
  if (vote?.type !== 'exileVote' || vote.day !== e.day) return null;
  const rows = vote['rows'] as VoteNote['rows'];
  const most = Math.max(...rows.map((r) => r.score));
  const top = rows.filter((r) => r.score === most);
  return top.length === 1 ? top[0]!.target : null;
}

/** Was shot or named and is still in, and nothing else in the news says why. */
const stood = (m: Match, seat: Seat, news: PublicEvent[]): boolean =>
  !m.at(seat).out && !m.at(seat).lost.length && !news.some((e) => e.type === 'noExile' || ('seat' in e && e.seat === seat));

/** Somebody left the game by day since `from`. */
export const leftSince = (s: GameState, from: number): boolean => s.players.some((p) => p.out && p.left && !p.left.night && p.left.at > from);

/** Whoever leaves in the first night has last words. Not when the game begins by day: they have all had their talk. */
const nightWords = (s: GameState, night: number): boolean => night === 1 && !s.rules.guessRoles;

/** Somebody left in a night without last words, and it was announced since `from`. */
export const silentNight = (s: GameState, from: number): boolean =>
  s.log.slice(from).some((raw) => {
    const e = toPublic(raw);
    return e.type === 'nightDeaths' && !nightWords(s, raw.day!) && e.seats.some((x) => s.players[x - 1]!.out);
  });

/**
 * Who has last words for what happened since `from`: everyone who left by day, whatever the reason and whatever the role,
 * and everyone who left in the first night (see `nightWords`) if no wolf broke off the day. This looks at when somebody left
 * and never at how, so a new role or a new way out needs nothing here. Only whoever broke a rule and had to go is not there to speak.
 */
export function lastWordsSince(s: GameState, from: number): Seat[] {
  const broken = s.log.slice(from).some((e) => e.public && BREAKS.has(toPublic(e).type));
  return s.players
    .filter((p) => p.out && !p.absent && p.left && p.left.at > from && (!p.left.night || (nightWords(s, p.left.round) && !broken)))
    .sort((a, b) => a.left!.order - b.left!.order)
    .map((p) => p.seat);
}

/** Ends the talk and the vote of the day. */
const BREAKS = new Set<PublicEvent['type']>(['selfDestruct', 'induced']);
/** What `followed` can come after. */
const LEADS = new Set<PublicEvent['type']>(['exiled', 'accuse', ...BREAKS, 'take', 'sting']);

function toPublic({ public: _p, night: _n, day: _d, ...event }: LogEvent): PublicEvent {
  // The Blood Moon's self-destruct is the same for everyone at the table; its role is a separate event.
  return (event.type === 'bloodMoon' ? { ...event, type: 'selfDestruct' } : event) as unknown as PublicEvent;
}

/** Passes over the exit skills, and then those before nightfall, when the board has none, or when everyone knows that they cannot be used. The badge still has to be passed on. */
export function skipExit(s: GameState): GameState {
  const { phase } = s;
  const pass = phase.kind === 'skills' ? !engine.exitAsked(s) && !phase.entries.some((e) => e.hasBadge) : phase.kind === 'dusk' ? duskIdle(s) : phase.kind === 'revote' && revoteIdle(s);
  return pass ? skipExit(engine.apply(s, { type: 'next' })) : s;
}

/** Everyone can tell that nobody has a skill to use before nightfall. From public events and the board alone, never from the cards. */
function duskIdle(s: GameState): boolean {
  const board = s.players.flatMap((p) => [...p.lost, ...p.cards]).map((c) => c.role);
  const today = s.log.filter((e) => e.public && e.type === 'exileVote' && e.day === s.round);
  if (!today.some((e) => Object.values(e['votes'] as VoteNote['votes']).some((target) => target !== null))) return true;
  // Whoever mimics somebody may have learned the skill.
  if (board.some((r) => mimics(content.roles[r as RoleName]))) return false;
  const shown = publicRoles(s, board);
  const acts = board.filter((r) => (content.roles[r as RoleName] as Role).skills.some((k) => isDayUsable(k) && k.windows.includes('dusk')));
  return acts.every((r) => s.players.some((p) => shown[p.seat] === r && ((p.out && s.exiledToday !== p.seat) || s.log.some((e) => e.type === 'sting' && e['seat'] === p.seat))));
}
/** The one who can undo a vote has done so, or is out, for all to see. */
function revoteIdle(s: GameState): boolean {
  const board = s.players.flatMap((p) => [...p.lost, ...p.cards]).map((c) => c.role);
  if (board.some((r) => mimics(content.roles[r as RoleName]))) return false;
  const shown = publicRoles(s, board);
  const acts = board.filter((r) => (content.roles[r as RoleName] as Role).skills.some((k) => isDayUsable(k) && k.windows.includes('revote')));
  return acts.every((r) => s.players.some((p) => shown[p.seat] === r && (p.out || s.log.some((e) => e.type === 'rewind' && e['seat'] === p.seat))));
}
/** Can have the skills of another role: from a player, or from a card. */
export const mimics = (role: Role) => Object.values(role.night).flat().some((k) => k.id === 'mimic' || k.id === 'pickCard');

/** Somebody was made to self-destruct today, and has not taken anyone along yet. The night may be announced in between. */
function justBlown(s: GameState): boolean {
  const last = s.log.findLast((e) => e.public && !['cardLost', 'followed', 'nightDeaths'].includes(e.type));
  return last?.type === 'induced' && last.day === s.round;
}
/** Who was just shot, or made to self-destruct, when everyone else who is out has shot already. Otherwise the question stays open to all, because a shot cuts their time short. */
function justShot(s: GameState): { named?: number } {
  const last = s.log.findLast((e) => e.public && e.type !== 'cardLost');
  if (!last || s.phase.kind !== 'skills' || !(last.type === 'induced' || shotBy(s, last))) return {};
  const seat = last[last.type === 'induced' ? 'seat' : 'target'] as Seat;
  const shot = s.log.filter((e) => shotBy(s, e)).map((e) => e['by']);
  return s.phase.entries.every((e) => e.seat === seat || shot.includes(e.seat)) ? { named: seat } : {};
}

/** Somebody who is out took another player along in the time for exit skills. A White Wolf King does it with the self-destruct. */
const shotBy = (s: GameState, e: LogEvent): boolean =>
  e.public && (e.type === 'shoot' || (e.type === 'take' && s.log.some((x) => x.type === 'induced' && x['seat'] === e['by'])));

/** Who speaks first if the sheriff picks this side. The robot does not talk, so it is passed over. */
export const firstBeside = (s: GameState, clockwise: boolean, robot?: Seat): Seat => new Match(content, s).speaking.orderBeside(clockwise, s.speaking!.dead).find((x) => x !== robot) ?? s.sheriff!;

/** The stage that shows the engine's current phase of the day. */
export function dayStage(s: GameState): DayStage {
  const day = s.round;
  const { phase, speaking } = s;
  const besideDead = speaking?.dead !== undefined && { dead: speaking.dead };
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
      return { kind: 'exit', day, badge: phase.entries.find((e) => e.hasBadge)?.seat ?? null, keeps: phase.entries.some((e) => e.hasBadge && !s.players[e.seat - 1]!.out), asks: engine.exitAsked(s), ...justShot(s), ...(justBlown(s) && { blown: true as const }) };
    case 'speech':
      return speaking!.chosenBy !== null
        ? { kind: 'direction', day, sheriff: speaking!.chosenBy, first: { clockwise: firstBeside(s, true), counter: firstBeside(s, false) }, ...besideDead }
        : { kind: 'speech', day, ...(s.withheld && { late: true as const }), order: order(), clockwise: speaking!.clockwise, start: s.sheriff === null ? 'random' : s.players[s.sheriff - 1]!.absent ? 'absent' : 'chosen', ...besideDead };
    case 'verdict':
      return { kind: 'verdict', day, seat: phase.seat };
    case 'exileVote':
      return { kind: 'exileVote', day, round: phase.round, candidates: phase.candidates, voters: phase.voters };
    case 'exilePk':
      return { kind: 'exilePk', day, tied: phase.tied };
    case 'revote':
      return { kind: 'revote', day };
    case 'plea':
      return { kind: 'plea', day, seat: phase.seat };
    case 'rescue': {
      const p = phase.pending;
      if (!p) return { kind: 'rescue', day };
      // Who induced somebody stays unknown: the table only sees who self-destructs.
      const target = p.target as Seat;
      return { kind: 'rescue', day, broke: p.type === 'duel' ? { seat: p.seat, duel: target } : { seat: p.type === 'induce' ? target : p.seat } };
    }
    case 'dusk':
      return { kind: 'dusk', day };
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
    case 'speech':
      if (s.withheld) return 'rescue';
      return s.verdict && !s.players[s.verdict.seat - 1]!.out ? 'verdict' : 'exileVote';
    case 'exilePk':
    case 'plea': return 'exileVote';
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
  const open = s.log.filter((e) => e.public);
  return open.flatMap((e, i): VoteNote[] => {
    switch (e.type) {
      case 'sheriffElected':
      case 'badgeTaken': sheriff = e['seat'] as Seat; return [];
      case 'badgePassed': sheriff = e['target'] as Seat; return [];
      case 'badgeTorn':
      case 'badgeLost': sheriff = null; return [];
      case 'sheriffVote':
      case 'exileVote': return [{ day: e.day!, type: e.type, round: e.round as 1 | 2, votes: e.votes as VoteNote['votes'], rows: e.rows as VoteNote['rows'], sheriff, ...(e['undone'] === true && { undone: true as const }), ...(open[i + 1] && heldExile(s, open[i + 1]!) !== null && { held: true as const }) }];
      default: return [];
    }
  });
}

/** The roles on this board that can shoot. The board is public, so this tells nobody anything about the cards. */
function shootersOf(board: string[]): string[] {
  const all = [...new Set(board)].map((id) => ({ id, role: content.roles[id as RoleName] as Role }));
  // Who mimics a shooter can shoot too.
  const copied = all.some(({ role }) => role.mimicGives.some(isExitUsable));
  return all.filter(({ role }) => role.skills.some(isExitUsable) || (copied && mimics(role))).map(({ id }) => id);
}

/**
 * How each seat left, and the role that everyone at the table can now tell, both from public events only: never
 * from the cards. Whoever is exiled or dies at night stays unknown. `wolf` stands for a wolf of whatever kind.
 */
export function statuses(s: GameState, board: string): SeatStatus[] {
  const { ways, shown } = seenByAll(s, Object.keys(findBoard(board)!.roles));
  // The engine may be in the next night already while the judge still announces the day.
  const today = s.phase.kind === 'night' ? s.round - 1 : s.round;
  const held = new Set(s.log.filter((e) => e.day === today).map((e) => (e.type === 'boomFailed' || e.type === 'induceFailed' ? e['seat'] : heldExile(s, e))));
  return s.players.map((p) => ({
    seat: p.seat,
    out: p.out ? ways[p.seat] ?? 'love' : null,
    absent: p.absent,
    role: shown[p.seat] ?? null,
    // A card lost at night stays secret until the judge has announced it.
    hurt: !p.out && p.lost.length > 0 && !s.unannounced.includes(p.seat),
    ...(held.has(p.seat) && { shielded: true as const }),
  }));
}

/** The role that everyone can tell for a seat, on a board with these roles, or only `wolf` or `good`. */
export const publicRoles = (s: GameState, board: string[]): Record<Seat, string> => seenByAll(s, board).shown;

function seenByAll(s: GameState, board: string[]): { ways: Record<Seat, WayOut>; shown: Record<Seat, string> } {
  const ways: Record<Seat, WayOut> = {};
  const shown: Record<Seat, string> = {};
  const wolf = (x: Seat) => { if (!shown[x] || shown[x] === 'good') shown[x] = 'wolf'; };
  const shooters = shootersOf(board);
  /** Whoever left through this took somebody along, which only the Wolf Beauty does. */
  let lead: Seat[] = [];
  for (const event of s.log) {
    if (!event.public) continue;
    const e = toPublic(event);
    if (LEADS.has(e.type)) lead = e.type === 'sting' ? e.targets : 'target' in e ? [e.target] : 'seat' in e ? [e.seat] : [];
    if (e.type === 'nightDeaths') for (const x of e.seats) ways[x] = 'night';
    else if (e.type === 'followed') {
      for (const x of e.seats) ways[x] = 'love';
      // With several taken at once, nobody can tell which of them it was.
      if (lead.length === 1) shown[lead[0]!] = 'wolfBeauty';
    } else if (e.type === 'exiled') ways[e.seat] = 'exile';
    else if (e.type === 'selfDestruct') { ways[e.seat] = 'boom'; wolf(e.seat); }
    // Everyone sees that it happened to them, and not who they are.
    else if (e.type === 'induced') ways[e.seat] = 'blown';
    else if (e.type === 'boomFailed') wolf(e.seat);
    else if (e.type === 'take') ways[e.target] = 'taken';
    else if (e.type === 'sting') { for (const x of e.targets) ways[x] = 'taken'; shown[e.seat] = 'pufferfish'; }
    else if (e.type === 'venom') shown[e.seat] = 'pufferfish';
    else if (e.type === 'rewind') shown[e.seat] = 'sequencePrince';
    else if (e.type === 'catRevealed') shown[e.seat] = 'whiteCat';
    else if (e.type === 'catLeaves' || e.type === 'woundedLeaves') ways[e.seat] = 'late';
    else if (e.type === 'duel') {
      ways[e.hit ? e.target : e.by] = 'duel';
      shown[e.by] = 'knight';
      if (e.hit) wolf(e.target);
      else shown[e.target] ??= 'good';
    } else if (e.type === 'shoot') {
      ways[e.target] = 'shot';
      if (shooters.length === 1) shown[e.by] = shooters[0]!;
    } else if (e.type === 'accuse') { ways[e.target] = 'named'; shown[e.by] = 'detective'; }
    else if (e.type === 'revealed') shown[e.seat] = e.role;
    else if (e.type === 'idiotRevealed') shown[e.seat] = 'idiot';
    else if (e.type === 'standIn') shown[e.seat] = 'scapegoat';
  }
  // Nothing in the log says that somebody left with a player who was shot, but everyone sees it.
  const shots = s.log.filter((x) => shotBy(s, x));
  if (shots.length === 1 && s.players.some((p) => p.out && !ways[p.seat])) shown[shots[0]!.target as Seat] = 'wolfBeauty';
  return { ways, shown };
}

/** What one player may do now. Add a field here only if that player may know it. */
export function dayView(s: GameState, stage: DayStage, seat: Seat, ballots: Record<Seat, Seat | null> = {}, draft?: Move): DayView {
  const view: DayView = { skills: [] };
  if (stage.kind === 'news' || stage.kind === 'lastWords' || stage.kind === 'over') return view;
  const { phase } = s;
  if (phase.kind === 'signup') view.signedUp = phase.answers[seat];
  if ((stage.kind === 'sheriffVote' || stage.kind === 'exileVote') && seat in ballots) view.vote = ballots[seat];
  if (phase.kind === 'skills' && phase.entries.some((e) => e.seat === seat && e.hasBadge)) {
    const m = new Match(content, s);
    view.badge = m.present().filter((x) => m.can(x, 'badge'));
  }
  view.skills = daySkills(s, seat);
  if (stage.kind === 'exit' && stage.asks && (stage.named ?? seat) === seat && phase.kind === 'skills' && phase.entries.some((e) => e.seat === seat && !e.known) && !s.log.some((e) => shotBy(s, e) && e['by'] === seat)) view.asked = true;
  if (draft) view.draft = { skill: draft.skill, target: draft.targets[0] ?? null };
  const ward = s.log.findLast((e) => ['guard', 'wardByDay'].includes(e.type) && e['by'] === seat && new Match(content, s).context.has(seat, 'ward'));
  if (ward && (ward.night ?? ward.day) === s.round) view.ward = ward['target'] as Seat;
  if (s.withheld) Object.assign(view, snake(s, seat));
  const blocked = engine.exitStatus(s, seat)?.blocked;
  if (blocked?.length) {
    // With a Dreamer on the board, nobody is told whether it was poison or a dream.
    // A Dreamer that nobody was dealt counts too, or this would tell that nobody has it.
    const dreamer = s.buried?.includes('dreamer') || s.players.some((p) => [...p.lost, ...p.cards].some((c) => c.role === 'dreamer'));
    view.blocked = [...new Set(blocked.map((why) => (dreamer && ['poison', 'dreamed'].includes(why) ? 'poisonOrDream' : why)))];
  }
  return view;
}

/** What the Alchemist knows of last night, as long as it has not been announced. */
function snake(s: GameState, seat: Seat): Pick<DayView, 'knives' | 'revived'> {
  const m = new Match(content, s);
  const k = m.skillsOf(seat).find((x) => x.id === 'revive');
  if (!k || m.context.isSealed(seat)) return {};
  const used = m.context.usage(seat, 'revive');
  if (used.times) return used.lastRound === s.round ? { revived: used.last[0] } : {};
  return { knives: m.context.attacked('knife') };
}

function daySkills(s: GameState, seat: Seat): SkillView[] {
  const m = new Match(content, s);
  const { phase } = s;
  if (m.at(seat).absent) return [];
  const others = m.choosable().filter((x) => x !== seat);
  const show = (k: Skill, target: boolean, seats = others): SkillView => ({ skill: actionOf(k), pick: target ? 1 : 0, seats: target ? seats : [], choices: [], team: false, required: false, confirm: true });
  if (phase.kind === 'skills') {
    return phase.entries.filter((e) => e.seat === seat).flatMap((e) => e.skills.map((id) => m.skill(id))).filter(isExitUsable).map((k) => show(k, true));
  }
  if (phase.kind === 'verdict') return phase.seat === seat ? [m.skill(phase.skill)].filter(isVerdictUsable).map((k) => show(k, true)) : [];
  const now = phaseOf(phase);
  return now.usable(m, seat).map((k) => show(k, k.needsTarget, k.needsTarget ? now.targets(m, seat, k) : []));
}

export function toDayAction(seat: Seat, a: DayAction): Action {
  if (a.type === 'move') return { type: a.skill, seat, target: a.targets[0] ?? null };
  return { ...a, seat };
}
