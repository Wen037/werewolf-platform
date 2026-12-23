import type { Text } from './boards.ts';

export interface Step {
  name: Text;
  seconds: number;
  /** Everyone knows this step does nothing on other nights, so skipping it gives nothing away. */
  nights?: { from?: number; to?: number };
}

const DEFAULT_SECONDS = 15;

/** Stages of the day that have a countdown. The talk has none. */
export const daySteps = {
  turnCheck: day('看有没有被转化', 'Check if turned'),
  signup: day('上警报名', 'Sheriff sign-up', 10),
  lastCall: day('退水自爆环节', 'Last call', 5),
  sheriffVote: day('警长投票', 'Sheriff vote', 5),
  exit: day('出局技能', 'Exit skills', 5),
  direction: day('选发言顺序', 'Speaking order'),
  verdict: day('侦探指定', 'Detective names'),
  exileVote: day('放逐投票', 'Exile vote'),
} satisfies Record<string, Pick<Step, 'name' | 'seconds'>>;
export type DayStep = keyof typeof daySteps;

export const stepName = (id: string): Text => (id in daySteps ? daySteps[id as DayStep] : steps[id]!).name;
export const defaultSeconds = (id: string): number => (id in daySteps ? daySteps[id as DayStep] : steps[id]!).seconds;

/** Whoever has to pass the badge on gets this much longer. Everyone knows who the sheriff is. */
const BADGE_SECONDS = 10;
/** How long a stage of the day counts down. */
export const stageSeconds = (stage: { kind: string; badge?: number | null }, set: Record<string, number>): number =>
  (set[stage.kind] ?? defaultSeconds(stage.kind)) + (stage.kind === 'exit' && stage.badge != null ? BADGE_SECONDS : 0);

function day(zh: string, en: string, seconds = DEFAULT_SECONDS) {
  return { name: { zh, en }, seconds };
}

export const SECONDS_MIN = 5;
export const SECONDS_MAX = 90;
export const SECONDS_STEP = 5;
/** The judge counts down the last seconds of every step of the night, and of these stages of the day. */
export const COUNTDOWN = 5;
export const COUNTED_BY_DAY = ['signup', 'lastCall', 'sheriffVote', 'exit', 'exileVote'];

/** Night steps, named as in the engine. */
export const steps: Record<string, Step> = {
  goldenBaby: step('金宝宝', 'Golden Baby'),
  nightmare: step('梦魇', 'Nightmare'),
  magician: step('魔术师', 'Magician'),
  // The gift has to be given in the first night, so later nights go without these two.
  merchant: { ...step('奇迹商人', 'Merchant'), nights: { to: 1 } },
  luckyNotice: { ...step('看手机', 'Phone check'), nights: { to: 1 } },
  lonelyGirl: { ...step('混血儿', 'Half-Blood'), nights: { to: 1 } },
  gravekeeper: { ...step('守墓人', 'Gravekeeper'), nights: { from: 2 } },
  dancer: { ...step('舞者', 'Dancer', 20), nights: { from: 2 } },
  // Two things to do: look for a dancer, then give the mask.
  masker: { ...step('假面', 'Masked Wolf', 20), nights: { from: 2 } },
  hiddenWolf: step('觉醒隐狼', 'Hidden Wolf'),
  gargoyle: step('石像鬼', 'Gargoyle'),
  mirror: step('魔镜少女', 'Mirror Girl'),
  guard: step('守卫', 'Guard'),
  wolves: { ...step('狼人', 'Werewolves'), seconds: 50 },
  awakened: { ...step('觉醒石像鬼', 'Awakened Gargoyle'), nights: { to: 1 } },
  wolfBeauty: step('狼美人', 'Wolf Beauty'),
  phantomKing: step('怪盗狼王', 'Phantom Wolf'),
  witch: step('女巫', 'Witch'),
  witcher: { ...step('猎魔人', 'Demon Hunter'), nights: { from: 2 } },
  hunter: step('猎人', 'Hunter'),
  dog: { ...step('警犬', 'Police Dog'), nights: { from: 2 } },
  seer: step('预言家', 'Seer'),
  // Two players believe to be the Seer on some boards, so they wake one after the other.
  seer1: step('预言家 1', 'Seer 1'),
  seer2: step('预言家 2', 'Seer 2'),
  lucky: step('幸运儿', 'Lucky One'),
};

function step(zh: string, en: string, seconds = DEFAULT_SECONDS): Step {
  return { name: { zh, en }, seconds };
}

export function happens(id: string, night: number): boolean {
  const { from = 1, to = Infinity } = steps[id]!.nights ?? {};
  return night >= from && night <= to;
}
