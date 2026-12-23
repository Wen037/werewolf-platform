import type { Text } from './boards.ts';

export interface Step {
  name: Text;
  /** What the judge asks, after "X, open your eyes". */
  ask: Text;
  seconds: number;
  /** Everyone knows this step does nothing on other nights, so skipping it gives nothing away. */
  nights?: { from?: number; to?: number };
}

const DEFAULT_SECONDS = 15;

/** Stages of the day that have a countdown. The talk has none. */
export const daySteps = {
  turnCheck: day('看有没有被转化', 'Check if turned'),
  signup: day('上警报名', 'Sheriff sign-up'),
  sheriffVote: day('警长投票', 'Sheriff vote'),
  exit: day('出局技能', 'Exit skills'),
  direction: day('选发言顺序', 'Speaking order'),
  verdict: day('侦探指定', 'Detective names'),
  exileVote: day('放逐投票', 'Exile vote'),
} satisfies Record<string, Pick<Step, 'name' | 'seconds'>>;
export type DayStep = keyof typeof daySteps;

export const stepName = (id: string): Text => (id in daySteps ? daySteps[id as DayStep] : steps[id]!).name;
export const defaultSeconds = (id: string): number => (id in daySteps ? daySteps[id as DayStep] : steps[id]!).seconds;

function day(zh: string, en: string) {
  return { name: { zh, en }, seconds: DEFAULT_SECONDS };
}

export const SECONDS_MIN = 5;
export const SECONDS_MAX = 90;
export const SECONDS_STEP = 5;
/** The judge counts down the last seconds of every step of the night. */
export const COUNTDOWN = 5;

/** Night steps, named as in the engine. */
export const steps: Record<string, Step> = {
  goldenBaby: step('金宝宝', 'Golden Baby', '请和其他金宝宝互认', 'find the other Golden Babies'),
  nightmare: step('梦魇', 'Nightmare', '请选一名玩家恐惧', 'choose a player to block'),
  magician: step('魔术师', 'Magician', '请选两名玩家交换号码', 'choose two players to swap'),
  // The gift has to be given in the first night, so later nights go without these two.
  merchant: { ...step('奇迹商人', 'Merchant', '请选一名幸运儿，送一个技能', 'choose a lucky player and a gift'), nights: { to: 1 } },
  luckyNotice: { ...step('看手机', 'Phone check', '', ''), nights: { to: 1 } },
  lonelyGirl: { ...step('混血儿', 'Half-Blood', '请选一名玩家做榜样', 'choose your idol'), nights: { to: 1 } },
  gravekeeper: { ...step('守墓人', 'Gravekeeper', '请看昨天被放逐的人是好是坏', 'see whether yesterday’s exile was good'), nights: { from: 2 } },
  dancer: { ...step('舞者', 'Dancer', '请选三名玩家共舞', 'choose three players to dance'), nights: { from: 2 } },
  masker: { ...step('假面', 'Masked Wolf', '请选一名玩家戴上面具', 'choose a player to mask'), nights: { from: 2 } },
  hiddenWolf: step('觉醒隐狼', 'Hidden Wolf', '请决定今晚要不要模仿', 'decide whether to mimic someone'),
  gargoyle: step('石像鬼', 'Gargoyle', '请选一名玩家查验', 'choose a player to check'),
  mirror: step('魔镜少女', 'Mirror Girl', '请选一名玩家查验', 'choose a player to check'),
  guard: step('守卫', 'Guard', '请选一名玩家守护', 'choose a player to guard'),
  wolves: { ...step('狼人', 'Werewolves', '和队友选一名玩家击杀', 'choose a target with your pack'), seconds: 50 },
  awakened: { ...step('觉醒石像鬼', 'Awakened Gargoyle', '请选一名挨着狼人的玩家转化', 'choose a player beside a wolf to turn'), nights: { to: 1 } },
  wolfBeauty: step('狼美人', 'Wolf Beauty', '请选一名玩家魅惑，也可以空连', 'choose a player to charm, or nobody'),
  phantomKing: step('怪盗狼王', 'Phantom Wolf', '请决定今晚要不要顶盾', 'decide whether to use your shield'),
  witch: step('女巫', 'Witch', '请决定今晚用不用药', 'decide whether to use a potion'),
  witcher: { ...step('猎魔人', 'Demon Hunter', '请选一名玩家狩猎', 'choose a player to hunt'), nights: { from: 2 } },
  hunter: step('猎人', 'Hunter', '请看今晚能不能开枪', 'see whether you can shoot tonight'),
  dog: { ...step('警犬', 'Police Dog', '请选一名玩家', 'choose a player'), nights: { from: 2 } },
  seer: step('预言家', 'Seer', '请选一名玩家查验', 'choose a player to check'),
  // Two players believe to be the Seer on some boards, so they wake one after the other.
  seer1: step('预言家 1', 'Seer 1', '请选一名玩家查验', 'choose a player to check'),
  seer2: step('预言家 2', 'Seer 2', '请选一名玩家查验', 'choose a player to check'),
  lucky: step('幸运儿', 'Lucky One', '请决定今晚用不用技能', 'decide whether to use your skill'),
};

function step(zh: string, en: string, askZh: string, askEn: string): Step {
  return { name: { zh, en }, ask: { zh: askZh, en: askEn }, seconds: DEFAULT_SECONDS };
}

export function happens(id: string, night: number): boolean {
  const { from = 1, to = Infinity } = steps[id]!.nights ?? {};
  return night >= from && night <= to;
}
