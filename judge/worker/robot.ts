import { nextRandom } from '../engine/src/core/random.ts';
import type { GameView, Move, RobotReply } from '../shared/protocol.ts';

/**
 * How the robot player decides. It holds a villager or a plain wolf and never talks by day, so it does not run for
 * sheriff either. Everything here is worked out from the robot's own `GameView`, the same as a person's phone would get,
 * so it cannot use what its seat does not know. The one exception is `ballotOf`, for following a vote.
 */
export interface Robot {
  seat: number;
  /** Its own chance, apart from the engine's. */
  seed: number;
  /** A wolf that was told to self-destruct on this day. */
  boom: number | null;
  /** A wolf that was told whose vote to go by on this day. */
  follow: { day: number; seat: number } | null;
  /** How much of the pack's chat it has read. */
  read: { night: number; lines: number };
  /** Whose vote it followed, for the review. */
  follows: { day: number; round: number; seat: number }[];
}

export const newRobot = (seat: number, seed: number): Robot => ({ seat, seed, boom: null, follow: null, read: { night: 0, lines: 0 }, follows: [] });

/** Out of a hundred votes to exile, so many are for nobody. With a pack to follow, a vote is worth more. */
const ABSTAINS = { alone: 30, pack: 20 };

export const roll = (r: Robot, max: number) => nextRandom(r, max);
const pick = <T>(r: Robot, list: readonly T[]): T | undefined => (list.length ? list[roll(r, list.length)] : undefined);

// ── Night ──

/**
 * With most of the pack. When they are split it stays out of it. When nobody has voted it goes for the sheriff, or else
 * anyone. The last wolf has nobody to go by and kills at random.
 */
export function knife(r: Robot, v: GameView): Move | null {
  const turn = v.me!.turn;
  const skill = turn?.skills.find((k) => k.team);
  if (!turn?.teammates || !skill) return null;
  const alone = turn.teammates.every((x) => x === r.seat || v.seats[x - 1]!.out !== null);
  const votes = Object.entries(turn.votes ?? {}).filter(([seat]) => Number(seat) !== r.seat).map(([, target]) => target);
  let target: number | null | undefined;
  if (votes.length) {
    const count = (x: number | null) => votes.filter((y) => y === x).length;
    const most = Math.max(...votes.map(count));
    const top = [...new Set(votes)].filter((x) => count(x) === most);
    target = top.length === 1 ? top[0] : null;
  } else {
    const prey = skill.seats.filter((x) => !turn.teammates!.includes(x));
    target = !alone && v.sheriff !== null && prey.includes(v.sheriff) ? v.sheriff : pick(r, prey);
  }
  return target == null ? null : { skill: skill.skill, targets: [target] };
}

type Order = { boom: boolean } | { follow: number | null };
/**
 * Reads "5爆", "5不爆", "跟3" or "不跟", where 5 is the robot. The line has to be the order and nothing else, not even a
 * space, so that talk is never taken for one. In English only the case is free, as phones start a line with a capital.
 */
export function readOrder(text: string, seat: number): Order | null {
  const line = text.toLowerCase();
  if (line === `${seat}爆` || line === `${seat} boom`) return { boom: true };
  if (line === `${seat}不爆` || line === `${seat} no boom`) return { boom: false };
  if (line === '不跟' || line === 'no follow') return { follow: null };
  const target = /^(?:跟|follow )([1-9]\d?)$/.exec(line)?.[1];
  return target ? { follow: Number(target) } : null;
}

/** Reads what the pack wrote since last time, and answers. */
export function answerPack(r: Robot, v: GameView): RobotReply[] {
  const turn = v.me!.turn;
  if (v.stage.kind !== 'night' || !turn?.teammates || !turn.chat) return [];
  const { night } = v.stage;
  const replies: RobotReply[] = [];
  // An order is for one day, and last night's chat is gone, so it explains itself again.
  if (r.read.night !== night) {
    r.read = { night, lines: 0 };
    replies.push({ say: 'hello' });
  }
  for (const line of turn.chat.slice(r.read.lines)) {
    const order = line.seat === r.seat ? null : readOrder(line.text, r.seat);
    if (order) replies.push(obey(r, v, night, order));
  }
  r.read.lines = turn.chat.length + replies.length;
  return replies;
}

/** The last order counts, whoever gave it: self-destructing and following replace each other. */
function obey(r: Robot, v: GameView, night: number, order: Order): RobotReply {
  if ('boom' in order) {
    r.boom = order.boom ? night : null;
    if (order.boom) r.follow = null;
    return { say: !order.boom ? 'noBoom' : electionAhead(v, night) ? 'boomAtCall' : 'boomAtTalk' };
  }
  const { follow: seat } = order;
  if (seat !== null && (seat === r.seat || !v.seats[seat - 1] || v.seats[seat - 1]!.out !== null)) return { say: 'cannotFollow', target: seat };
  r.follow = seat === null ? null : { day: night, seat };
  if (seat !== null) r.boom = null;
  return seat === null ? { say: 'noFollow' } : { say: 'follow', target: seat };
}

const ELECTION = ['sheriffElected', 'badgeLost', 'electionPaused'];
function electionAhead(v: GameView, night: number): boolean {
  const last = v.record.flatMap((e) => ('event' in e && ELECTION.includes(e.event.type) ? [e.event.type] : [])).at(-1);
  return night === 1 || last === 'electionPaused';
}

// ── Day ──

/** The next sheriff is anyone, as it knows nobody it could trust, or may not say so. */
export const passBadge = (r: Robot, to: number[]): number | null => pick(r, to) ?? null;

/** Decided when the vote closes. `ballotOf` tells what one player voted, null for nobody. */
export function vote(r: Robot, v: GameView, ballotOf: (seat: number) => number | null): number | null {
  const { stage } = v;
  if (stage.kind !== 'sheriffVote' && stage.kind !== 'exileVote') return null;
  const told = r.follow?.day === stage.day ? r.follow.seat : null;
  // Nobody sees who votes for the badge, so there is nothing to give away: anyone on stage, or nobody.
  if (stage.kind === 'sheriffVote') return told !== null && stage.candidates.includes(told) ? told : pick(r, [null, ...stage.candidates])!;
  const follow = (seat: number) => {
    r.follows.push({ day: stage.day, round: stage.round, seat });
    return ballotOf(seat);
  };
  if (told !== null && ballotOf(told) !== null && ballotOf(told) !== r.seat) return follow(told);
  const others = stage.voters.filter((x) => x !== r.seat);
  const pack = v.me!.past.findLast((n) => n.kind === 'pack')?.mates ?? [];
  const mates = others.filter((x) => pack.includes(x));
  if (roll(r, 100) < ABSTAINS[mates.length ? 'pack' : 'alone']) return null;
  let pool = mates.length ? mates : others;
  while (pool.length) {
    const seat = pick(r, pool)!;
    if (ballotOf(seat) !== r.seat) return follow(seat);
    pool = pool.filter((x) => x !== seat);
  }
  return null;
}
