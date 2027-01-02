import { findBoard, roles, type Board } from './boards.ts';
import type { RecordEntry, Stage } from './protocol.ts';
import type { ReviewEvent } from './review.ts';

/*
 * A game that the host took over by hand. The players finish it at the table without the site, then the host writes down
 * what happened, and the review shows it after what the site itself recorded.
 */

/** How long the host can add to the review after the roles were shown. */
export const FILL_HOURS = 24;
/** The last night or day that can be written down. */
export const LAST_DAY = 20;
export const NOTE_MAX = 40;
const ENTRIES_MAX = 300;

/** Once the news of the night is out. Before that, offering it would say that there is no news, or who knows it. `opening` is a day without a night before it. */
export function mayTakeOver(stage: Stage, record: readonly RecordEntry[], opening: boolean): boolean {
  if (stage.kind === 'cards' || stage.kind === 'night' || stage.kind === 'over' || stage.kind === 'manual') return false;
  return opening || record.some((e) => e.day === stage.day && 'event' in e && e.event.type === 'nightDeaths');
}

/** Whom the host can name as the winner. */
export const sidesOf = (board: string): string[] => ['good', 'wolf', ...(findBoard(board)!.roles.curseFox ? ['fox'] : [])];

export interface SkillSpec {
  /** How many players it is used on. */
  pick: number;
  /** `camp`: what a check showed. It may stay open. */
  choices?: 'camp' | 'gift' | 'card';
  /** Only in the first night. */
  first?: true;
  /** From the second night on. */
  later?: true;
  /** Used by day, in secret. */
  day?: true;
}

/** Every skill that can be written down, in the order of the night. The names are the engine's. */
export const SKILLS: Record<string, SkillSpec> = {
  fear: { pick: 1 },
  swap: { pick: 2 },
  eclipse: { pick: 1 },
  mist: { pick: 3 },
  gift: { pick: 1, choices: 'gift', first: true },
  worship: { pick: 1, first: true },
  dance: { pick: 3, later: true },
  peek: { pick: 1, later: true },
  mask: { pick: 1, later: true },
  mimic: { pick: 1 },
  pickCard: { pick: 0, choices: 'card' },
  dream: { pick: 1 },
  guard: { pick: 1 },
  bewitch: { pick: 1, later: true },
  packKnife: { pick: 1 },
  knife: { pick: 1 },
  extraKnife: { pick: 1 },
  slaughter: { pick: 0 },
  convert: { pick: 1, first: true },
  charm: { pick: 1 },
  cloak: { pick: 0 },
  save: { pick: 1 },
  poison: { pick: 1 },
  hunt: { pick: 1, later: true },
  bite: { pick: 1, later: true },
  check: { pick: 1, choices: 'camp' },
  curse: { pick: 1 },
  ravenClaw: { pick: 1 },
  revive: { pick: 1, day: true },
  wardByDay: { pick: 1, day: true },
  induce: { pick: 1, day: true },
};

/** What each role can do. Skills that somebody got from another player or a card are under "other skills". A test compares this with the engine. */
export const ROLE_SKILLS: Record<string, string[]> = {
  lonelyGirl: ['worship'],
  lampSeer: ['check'],
  seer: ['check'],
  witch: ['save', 'poison'],
  guard: ['guard'],
  mirror: ['check'],
  poisoner: ['poison'],
  dog: ['bite'],
  dancer: ['dance'],
  magician: ['swap'],
  dreamer: ['dream'],
  witcher: ['hunt'],
  merchant: ['gift'],
  pureLady: ['check'],
  awakenedGuard: ['guard', 'wardByDay'],
  crow: ['curse'],
  foxKit: ['bewitch'],
  alchemist: ['mist', 'revive'],
  awakenedWhiteWolfKing: ['induce'],
  wolfWitch: ['check'],
  eclipseConsort: ['eclipse'],
  wolfBeauty: ['charm'],
  phantomKing: ['cloak'],
  nightmare: ['fear'],
  awakenedGargoyle: ['convert'],
  hiddenWolf: ['mimic', 'knife'],
  armorWolf: ['mimic', 'knife'],
  gargoyle: ['check', 'knife'],
  treasureMaster: ['pickCard', 'knife'],
  ravenClaw: ['ravenClaw'],
  masker: ['peek', 'mask', 'knife'],
};
/** Checks that show a side. The others show the exact role, and the review lists all roles anyway. */
export const SEES_CAMP = ['seer', 'lampSeer'];

/** What everyone at the table saw, in the order of the day. `needs`: only on a board with one of these roles. */
export const DAY_KINDS = {
  nightDeaths: { fields: 'seats', once: true },
  sheriffElected: { fields: 'seat', once: true },
  selfDestruct: { fields: 'seat' },
  duel: { fields: 'byTarget', needs: ['knight'] },
  accuse: { fields: 'byTarget', needs: ['detective'] },
  exileVote: { fields: 'votes' },
  idiotRevealed: { fields: 'seat', needs: ['idiot'] },
  /** Nobody is `noExile`. */
  exiled: { fields: 'seat', once: true },
  sting: { fields: 'seatTargets', needs: ['pufferfish'] },
  followed: { fields: 'seats' },
  shoot: { fields: 'byTarget' },
  /** To nobody is `badgeTorn`. */
  badgePassed: { fields: 'byTarget' },
  note: { fields: 'text' },
} as const satisfies Record<string, { fields: 'seat' | 'seats' | 'byTarget' | 'seatTargets' | 'votes' | 'text'; once?: true; needs?: string[] }>;
export type DayKind = keyof typeof DAY_KINDS;
/** The kind that an event is listed under. */
export const kindOf = (type: string): string => ({ noExile: 'exiled', badgeTorn: 'badgePassed' })[type] ?? type;

/** One night or day. */
export interface Part { time: 'night' | 'day'; n: number }
export const timeOf = (e: ReviewEvent): Part => (e.night !== undefined ? { time: 'night', n: e.night } : { time: 'day', n: e.day! });

/** What the host may add to: from the day of the takeover up to night or day `last`. */
export function partsFrom(day: number, last: number, board: Board): Part[] {
  const parts: Part[] = [{ time: 'day', n: day }];
  // Where the game begins by day, the night belongs to the day before it.
  if (board.guess) parts.push({ time: 'night', n: day });
  for (let n = day + 1; n <= last; n++) {
    const both: Part[] = [{ time: 'night', n }, { time: 'day', n }];
    parts.push(...(board.guess ? both.reverse() : both));
  }
  return parts;
}

/** Who left through these events. */
export function leftIn(events: readonly ReviewEvent[]): number[] {
  return events.flatMap((e) => {
    switch (e.type) {
      case 'nightDeaths':
      case 'followed': return e.seats as number[];
      case 'exiled':
      case 'selfDestruct': return [e.seat as number];
      case 'sting': return e.targets as number[];
      case 'duel': return [(e.hit ? e.target : e.by) as number];
      case 'shoot':
      case 'accuse': return [e.target as number];
      default: return [];
    }
  });
}

/**
 * Reads what a browser sent. Null when anything is not as it should be. Keeps only what it knows, so nothing else gets into
 * the review, and sorts it in the order of the game.
 */
export function cleanEntries(raw: unknown, { board: id, day }: { board: string; day: number }): ReviewEvent[] | null {
  const board = findBoard(id);
  if (!board || !Array.isArray(raw) || raw.length > ENTRIES_MAX) return null;
  const parts = partsFrom(day, LAST_DAY, board);
  const place = ({ time, n }: Part) => parts.findIndex((p) => p.time === time && p.n === n);
  const order = [...Object.keys(SKILLS), ...Object.keys(DAY_KINDS)];
  const all: ReviewEvent[] = [];
  for (const e of raw) {
    const clean = cleanEntry(e, board);
    if (!clean || place(timeOf(clean)) < 0) return null;
    all.push(clean);
  }
  const rank = (e: ReviewEvent) => place(timeOf(e)) * 1000 + order.indexOf(kindOf(e.type));
  return all.sort((a, b) => rank(a) - rank(b));
}

function cleanEntry(raw: unknown, board: Board): ReviewEvent | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const e = raw as Record<string, unknown>;
  const { type } = e;
  if (typeof type !== 'string' || (e.night === undefined) === (e.day === undefined)) return null;
  const seat = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= board.players;
  const seats = (x: unknown): x is number[] => Array.isArray(x) && x.every(seat) && new Set(x).size === x.length;
  const night = e.night !== undefined;
  const when = night ? { night: e.night as number } : { day: e.day as number };
  const made = (rest: Record<string, unknown>, open = !night): ReviewEvent => ({ type, public: open, ...when, ...rest });

  if (type === 'note') {
    const text = typeof e.text === 'string' ? e.text.replace(/[\p{C}\s]+/gu, ' ').trim() : '';
    return text && [...text].length <= NOTE_MAX ? made({ text }) : null;
  }
  if (Object.hasOwn(SKILLS, type)) {
    const spec = SKILLS[type]!;
    if (!!spec.day === night) return null;
    if (type === 'packKnife') return e.target === null || seat(e.target) ? made({ votes: {}, target: e.target }, false) : null;
    if (!seat(e.by) || !seats(e.targets) || e.targets.length !== spec.pick) return null;
    const { choice, result } = e;
    if (spec.choices === 'gift' && !['check', 'poison', 'guard'].includes(choice as string)) return null;
    if (spec.choices === 'card' && !(typeof choice === 'string' && Object.hasOwn(board.roles, choice) && Object.hasOwn(roles, choice))) return null;
    if (result !== undefined && !(spec.choices === 'camp' && (result === 'good' || result === 'wolf'))) return null;
    return made({ by: e.by, targets: e.targets, ...(spec.choices && spec.choices !== 'camp' && { choice }), ...(result !== undefined && { result }) }, false);
  }
  if (night) return null;
  if (type === 'noExile') return made({});
  if (type === 'badgeTorn') return seat(e.by) ? made({ by: e.by }) : null;
  if (!Object.hasOwn(DAY_KINDS, type)) return null;
  switch (DAY_KINDS[type as DayKind].fields) {
    case 'seat': return seat(e.seat) ? made({ seat: e.seat }) : null;
    case 'seats': return seats(e.seats) ? made({ seats: e.seats }) : null;
    case 'seatTargets': return seat(e.seat) && seats(e.targets) ? made({ seat: e.seat, targets: e.targets }) : null;
    case 'byTarget': return seat(e.by) && seat(e.target) && (type !== 'duel' || typeof e.hit === 'boolean') ? made({ by: e.by, target: e.target, ...(type === 'duel' && { hit: e.hit }) }) : null;
    case 'votes': {
      if (typeof e.votes !== 'object' || e.votes === null || (e.round !== 1 && e.round !== 2)) return null;
      const votes = Object.entries(e.votes);
      return votes.length && votes.every(([by, target]) => seat(Number(by)) && (target === null || seat(target))) ? made({ round: e.round, votes: Object.fromEntries(votes.map(([by, target]) => [Number(by), target])) }) : null;
    }
    default: return null;
  }
}
