import { PLAYERS_MAX, type Lang } from '../../shared/boards.ts';

const each = (line: (seat: number) => string) => Array.from({ length: PLAYERS_MAX }, (_, i) => line(i + 1));

/**
 * Lines that are written but not recorded yet. Until then the device's own voice reads them.
 * The test lets only these lines go without a recording, and fails if one stays here after it is recorded.
 */
export const pendingLines: Record<Lang, string[]> = {
  zh: [
    '请所有玩家整理表情。',
    ...each((n) => `请 ${n} 号警长选择，顺时针 ${n} 号，逆时针 ${n} 号玩家发言。`),
    ...['顺时针', '逆时针'].flatMap((way) => ['选择', '未选择，随机由', '已离场，随机由'].flatMap((who) => each((n) => `警长${who}${way} ${n} 号开始发言。`))),
    '昨晚是平安夜。',
    ...each((n) => `昨晚 ${n}、${n} 号玩家出局。`),
    ...each((n) => `昨晚 ${n} 号玩家出局。`),
    ...each((n) => `${n} 号是否发动技能？`),
    ...each((n) => `${n} 号投给 ${n} 号。`),
    ...each((n) => `${n} 号被放逐出局。`),
    ...each((n) => `请 ${n} 号发表遗言。`),
    ...each((n) => `${n} 号依次发表遗言。`),
  ],
  en: [
    'Everyone, compose your faces.',
    ...each((n) => `Seat ${n}, choose who speaks first: clockwise seat ${n}, counterclockwise seat ${n}.`),
    ...['clockwise', 'counterclockwise'].flatMap((way) => ['The sheriff chose', 'Drawn at random:'].flatMap((who) => each((n) => `${who} ${way}, seat ${n} speaks first.`))),
    ...each((n) => `Seat ${n}, use a skill?`),
    ...each((n) => `Seat ${n} votes for seat ${n}.`),
    ...each((n) => `Seats ${n}, ${n}, ${n} vote for seat ${n}.`),
  ],
};
