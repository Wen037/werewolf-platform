import { content, type RoleName } from '../../engine/src/index.ts';
import { choicesOf, PLAYERS_MAX, roles, type Lang } from '../../shared/boards.ts';
import type { PublicEvent, SpeechStart, VoteRow } from '../../shared/protocol.ts';
import type { DayStage } from '../../src/day-text.ts';
import { texts } from '../../src/i18n.tsx';
import { clipPath, clipsOf } from '../../src/voice-clips.ts';
import { lineFor, nightLines } from '../../src/voice.tsx';

/*
 * Everything the judge can say, as examples. A line is recorded in parts with one number each,
 * so it is enough that every number once stands in every place of a line.
 */
const SEATS = Array.from({ length: PLAYERS_MAX }, (_, i) => i + 1);
const both = [true, false];
const rounds = [1, 2] as const;
const day = 1;

const other = (seat: number, step = 1) => ((seat - 1 + step) % SEATS.length) + 1;
/** This seat alone, first, in the middle and last. */
const lists = SEATS.flatMap((s) => [[s], [s, other(s), other(s, 2)], [other(s), s, other(s, 2)], [other(s), other(s, 2), s]]);
const pairs = SEATS.flatMap((s) => [{ by: s, target: other(s) }, { by: other(s), target: s }, { by: s, target: s }]);
const row = (target: number, voters: number[]): VoteRow => ({ target, voters, score: voters.length });
const rowLists = [
  [],
  ...lists.map((voters) => [row(other(voters[0]!), voters)]),
  [row(1, [3]), row(2, [4])],
];

type EventOf<T, E = PublicEvent> = E extends { type: infer U } ? (T extends U ? Omit<E, 'type'> : never) : never;
type Events = { [T in PublicEvent['type']]: EventOf<T>[] };
const seat = SEATS.map((s) => ({ seat: s }));
const seats = [{ seats: [] }, ...lists.map((list) => ({ seats: list }))];
const votes = rounds.flatMap((round) => rowLists.map((rows) => ({ rows, round, votes: {} })));
const winners = ['good', 'wolf', 'third'].map((winner) => ({ winner }));
/** The type makes sure that a new kind of news is added here too. */
const events: Events = {
  signup: seats, nightDeaths: seats, followed: seats.slice(1),
  withdraw: seat, sheriffElected: seat, idiotRevealed: seat, lastStand: seat, standIn: seat, disqualified: seat, badgeTaken: seat, exiled: seat, selfDestruct: seat,
  badgeLost: [{}], noExile: [{}], electionPaused: [{}], noLastWords: [{}],
  sheriffVote: votes, exileVote: votes,
  cardLost: SEATS.flatMap((s) => both.map((muted) => ({ seat: s, left: 1, muted }))),
  revealed: SEATS.flatMap((s) => [...Object.keys(roles).flatMap((role) => [{ seat: s, role }, { seat: s, role, dead: true as const }]), { seat: s, role: 'phantomKing', shielded: true as const }]),
  duel: pairs.flatMap((p) => both.map((hit) => ({ ...p, hit }))),
  shoot: pairs, accuse: pairs, badgePassed: pairs,
  badgeTorn: SEATS.map((by) => ({ by })),
  gameOver: winners,
};
const allEvents = Object.entries(events).flatMap(([type, list]) => list.map((e) => ({ type, ...e }) as PublicEvent));

const starts: SpeechStart[] = ['random', 'chosen', 'silent', 'absent', 'again'];
type Stages = { [K in DayStage['kind']]: Omit<Extract<DayStage, { kind: K }>, 'kind' | 'day'>[] };
const stages: Stages = {
  turnCheck: both.map((turns) => ({ turns })),
  signup: both.map((dawn) => ({ dawn })),
  campaign: both.flatMap((clockwise) => lists.flatMap((order) => [
    { withdrawn: [], round: 1 as const, resumed: false, dawn: true },
    { withdrawn: [], round: 1 as const, resumed: true, dawn: false },
    { withdrawn: [], round: 2 as const, resumed: false, dawn: false },
    { withdrawn: order, round: 1 as const, resumed: false, dawn: false },
  ].map((s) => ({ ...s, order, candidates: order, clockwise })))),
  sheriffVote: rounds.flatMap((round) => lists.map((candidates) => ({ round, candidates, voters: [] }))),
  news: [{ dawn: true, events: [] }, ...allEvents.map((e) => ({ dawn: false, events: [e] }))],
  exit: [null, ...SEATS].flatMap<{ badge: number | null; keeps: boolean; asks: boolean; named?: number }>((badge) => both.map((keeps) => ({ badge, keeps, asks: true }))).concat(SEATS.map((s) => ({ badge: null, keeps: false, asks: true, named: s }))),
  lastCall: [{ candidates: [], withdrawn: [] }],
  direction: SEATS.map((s) => ({ sheriff: s, first: { clockwise: s, counter: s } })),
  speech: starts.flatMap((start) => both.flatMap((clockwise) => SEATS.map((s) => ({ start, clockwise, order: [s, other(s)] })))).concat(rounds.map((lap) => ({ start: 'random', clockwise: true, order: SEATS, lap }))),
  verdict: seat,
  exileVote: rounds.flatMap((round) => lists.map((candidates) => ({ round, candidates, voters: [] }))),
  exilePk: lists.map((tied) => ({ tied })),
  lastWords: lists.map((list) => ({ seats: list })),
  over: winners.map((w) => ({ ...w, winners: [], players: [], mvp: [] })),
};
const allStages = Object.entries(stages).flatMap(([kind, list]) => list.map((s) => ({ kind, day, ...s }) as DayStage));

/** Whom the judge calls when everyone has to guess their own role. */
const guessed = [...new Set((['wolf', 'god', 'villager'] as const).flatMap((camp) => choicesOf(camp, true)).flatMap((role) => Object.keys(content.roles[role as RoleName].night)))];

export interface Clip { words: string; lang: Lang; path: string }

/** Every recording the judge needs. */
export const allClips: Clip[] = (['zh', 'en'] as const).flatMap((lang) => {
  const t = texts[lang];
  const lines = [t.voiceSample, lineFor({ kind: 'cards' }, t, lang), lineFor({ kind: 'cards', guess: true }, t, lang),
    ...guessed.map((step) => lineFor({ kind: 'night', night: 1, part: 'act', step, guess: true }, t, lang)), ...nightLines(t, lang), ...allStages.map((s) => lineFor(s, t, lang))];
  return [...new Set(lines.flatMap(clipsOf))].map((words) => ({ words, lang, path: clipPath(words, lang) }));
});
