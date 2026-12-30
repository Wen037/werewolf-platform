import type { Text } from './boards.ts';

export interface Step {
  name: Text;
  seconds: number;
  /** Everyone knows this step does nothing on other nights, so skipping it gives nothing away. */
  nights?: { from?: number; to?: number };
  /** There is something to choose here, so there is a button to confirm it. Without that it counts when time is up. */
  confirm?: true;
  /** Only called where everyone guesses their own role, so that whoever has nothing to do at night can find out too. */
  wakeOnly?: true;
}

const DEFAULT_SECONDS = 15;
/** On a board where nobody knows their own role: the time to open one's eyes before each step of the night. */
export const WAKE_SECONDS = 10;

/** Stages of the day that have a countdown. The talk has none. */
export const daySteps = {
  signup: day('上警报名', 'Sheriff sign-up', 10),
  lastCall: day('退水自爆环节', 'Last call', 5),
  sheriffVote: day('警长投票', 'Sheriff vote', 5),
  exit: day('出局技能', 'Exit skills', 5),
  direction: day('选发言顺序', 'Speaking order', 10),
  verdict: day('侦探指定', 'Detective names'),
  rescue: day('公布昨夜之前', 'Before the news of the night', 10),
  exileVote: day('放逐投票', 'Exile vote', 10),
  revote: day('退回重投', 'Vote again', 10),
  dusk: day('放逐后技能', 'After the exile vote', 10),
} satisfies Record<string, Pick<Step, 'name' | 'seconds'>>;
export type DayStep = keyof typeof daySteps;

/** Steps that take another time after the first night, when the pack already knows each other. */
const laterTimers: Record<string, Pick<Step, 'name' | 'seconds'>> = { wolvesLater: day('狼人（第二夜起）', 'Werewolves (from night 2)', 20) };
const firstNames: Record<string, Text> = { wolves: { zh: '狼人（第一夜）', en: 'Werewolves (night 1)' } };

/** Which of the host's settings times this step of the night. */
export const timerOf = (step: string, night: number): string => (night > 1 && `${step}Later` in laterTimers ? `${step}Later` : step);
/** Every setting for this step of the night. */
export const timersOf = (step: string): string[] => steps[step]!.wakeOnly ? [] : [...new Set([timerOf(step, 1), timerOf(step, 2)])];

const timed = (id: string) => laterTimers[id] ?? (id in daySteps ? daySteps[id as DayStep] : steps[id]!);
export const stepName = (id: string): Text => timed(id).name;
/** As the host sees it among the settings. */
export const timerName = (id: string): Text => firstNames[id] ?? stepName(id);
export const defaultSeconds = (id: string): number => timed(id).seconds;

/** How long this part of the night counts down on the screens. 0 when it does not. */
export function nightSeconds(stage: { part: string; night: number; step?: string }, set: Record<string, number>): number {
  if (stage.part === 'dawn') return DAWN_COUNTDOWN + 1;
  if (stage.part === 'wake') return WAKE_SECONDS;
  return stage.part === 'act' ? stageSeconds({ kind: timerOf(stage.step!, stage.night) }, set) : 0;
}

/** Whoever has to pass the badge on gets this much longer. Everyone knows who the sheriff is. */
const BADGE_SECONDS = 10;
/** Whoever was made to self-destruct did not see it coming, and has to pick a player. Everyone knows that they can. */
const BLOWN_SECONDS = 10;
/** How long a stage of the day counts down. */
export const stageSeconds = (stage: { kind: string; badge?: number | null; asks?: boolean; blown?: true }, set: Record<string, number>): number =>
  (stage.asks === false ? 0 : set[stage.kind] ?? defaultSeconds(stage.kind)) + (stage.kind === 'exit' && stage.badge != null ? BADGE_SECONDS : 0) + (stage.blown ? BLOWN_SECONDS : 0);

function day(zh: string, en: string, seconds = DEFAULT_SECONDS) {
  return { name: { zh, en }, seconds };
}

export const SECONDS_MIN = 5;
export const SECONDS_MAX = 90;
export const SECONDS_STEP = 5;
/** The judge counts down the last seconds of every step of the night, and of these stages of the day. */
export const COUNTDOWN = 5;
/** Before daybreak: "three, two, one", and then the day begins. */
export const DAWN_COUNTDOWN = 3;
export const COUNTED_BY_DAY = ['signup', 'lastCall', 'sheriffVote', 'exit', 'exileVote', 'revote', 'dusk', 'rescue'];

/** Night steps, named as in the engine. */
export const steps: Record<string, Step> = {
  goldenBaby: { ...step('金宝宝', 'Golden Baby'), nights: { to: 1 } },
  nightmare: { ...step('梦魇', 'Nightmare'), confirm: true },
  magician: { ...step('魔术师', 'Magician'), confirm: true },
  eclipseConsort: { ...step('蚀时狼妃', 'Eclipse Consort'), confirm: true },
  alchemist: { ...step('炼金魔女', 'Alchemist'), confirm: true },
  // The gift has to be given in the first night, so later nights go without these two.
  merchant: { ...step('奇迹商人', 'Merchant'), nights: { to: 1 }, confirm: true },
  luckyNotice: { ...step('看手机', 'Phone check'), nights: { to: 1 } },
  lonelyGirl: { ...step('混血儿', 'Half-Blood'), nights: { to: 1 }, confirm: true },
  gravekeeper: { ...step('守墓人', 'Gravekeeper'), nights: { from: 2 } },
  dancer: { ...step('舞者', 'Dancer', 20), nights: { from: 2 }, confirm: true },
  // Two things to do: look for a dancer, then give the mask.
  masker: { ...step('假面', 'Masked Wolf', 20), nights: { from: 2 }, confirm: true },
  hiddenWolf: { ...step('觉醒隐狼', 'Hidden Wolf'), confirm: true },
  armorWolf: { ...step('装甲狼', 'Armor Wolf'), confirm: true },
  // First a card, then its skill.
  treasureMaster: { ...step('盗宝大师', 'Treasure Master', 30), confirm: true },
  gargoyle: { ...step('石像鬼', 'Gargoyle'), confirm: true },
  mirror: { ...step('魔镜少女', 'Mirror Girl'), confirm: true },
  psychic: { ...step('通灵师', 'Psychic'), confirm: true },
  pureLady: { ...step('纯白之女', 'Pure Lady'), confirm: true },
  dreamer: { ...step('摄梦人', 'Dreamer'), confirm: true },
  guard: { ...step('守卫', 'Guard'), confirm: true },
  awakenedGuard: { ...step('觉醒守卫', 'Awakened Guard'), confirm: true },
  crow: { ...step('乌鸦', 'Crow'), confirm: true },
  foxKit: { ...step('子狐', 'Fox Kit'), nights: { from: 2 }, confirm: true },
  wolves: { ...step('狼人', 'Werewolves', 40), confirm: true },
  awakened: { ...step('觉醒石像鬼', 'Awakened Gargoyle'), nights: { to: 1 }, confirm: true },
  wolfWitch: { ...step('狼巫', 'Wolf Witch'), confirm: true },
  wolfBeauty: { ...step('狼美人', 'Wolf Beauty'), confirm: true },
  phantomKing: { ...step('怪盗狼王', 'Phantom Wolf'), confirm: true },
  witch: { ...step('女巫', 'Witch'), confirm: true },
  poisoner: { ...step('毒师', 'Poisoner'), confirm: true },
  witcher: { ...step('猎魔人', 'Demon Hunter'), nights: { from: 2 }, confirm: true },
  hunter: step('猎人', 'Hunter', 10),
  dog: { ...step('警犬', 'Police Dog'), nights: { from: 2 }, confirm: true },
  seer: { ...step('预言家', 'Seer'), confirm: true },
  ravenClaw: { ...step('狼鸦之爪', 'Raven Claw'), confirm: true },
  // Two players believe to be the Seer on some boards, so they wake one after the other.
  seer1: { ...step('预言家 1', 'Seer 1'), confirm: true },
  seer2: { ...step('预言家 2', 'Seer 2'), confirm: true },
  lucky: { ...step('幸运儿', 'Lucky One'), confirm: true },
  idiot: { ...step('白痴', 'Idiot'), wakeOnly: true },
  knight: { ...step('骑士', 'Knight'), wakeOnly: true },
  detective: { ...step('侦探', 'Detective'), wakeOnly: true },
  scapegoat: { ...step('替罪羊', 'Scapegoat'), wakeOnly: true },
  pufferfish: { ...step('河豚', 'Pufferfish'), wakeOnly: true },
  whiteCat: { ...step('白猫', 'White Cat'), wakeOnly: true },
  bear: { ...step('熊', 'Bear'), wakeOnly: true },
  sequencePrince: { ...step('定序王子', 'Sequence Prince'), wakeOnly: true },
  curseFox: { ...step('咒狐', 'Cursed Fox'), wakeOnly: true },
};

function step(zh: string, en: string, seconds = DEFAULT_SECONDS): Step {
  return { name: { zh, en }, seconds };
}

/** `guess`: what is done in the first night waits for whoever finds out later who they are. */
export function happens(id: string, night: number, guess = false): boolean {
  const { from = 1, to = Infinity } = steps[id]!.nights ?? {};
  return !steps[id]!.wakeOnly && night >= from && (guess || night <= to);
}
