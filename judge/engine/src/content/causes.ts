import type { Cause } from '../contract/index.ts';

/** 死因。夜里按这里的先后结算，也就是行动的先后：狼先行动，所以狼刀最先。加新死因时，插在它该结算的位置。 */
export const causes = {
  knife: {},
  /** 金刚狼完杀：守护和解药都无效，掉光所有的牌 */
  slaughtered: { takesAllCards: true },
  poison: { noExitSkill: true },
  /** 猎魔人狩猎 */
  hunted: { noExitSkill: true },
  /** 谍影重重：觉得自己是这个身份而睁眼，但不是。守护和解药都无效。 */
  misjudged: { noExitSkill: true, immediate: true },
  /** 奇迹商人送给了狼 */
  traded: { noExitSkill: true },
  /** 梦亡：连续两晚被摄梦，或者摄梦人夜里出局时正在梦游。守护和解药都无效。 */
  dreamed: { noExitSkill: true },
  /** 警犬咬人 */
  bitten: {},
  /** 舞池里人少的一方 */
  danced: {},
  /** 殉情 */
  lovesick: { noExitSkill: true },
  exile: {},
  shot: {},
  /** 被侦探指定 */
  accused: { noExitSkill: true },
  duel: { noExitSkill: true },
  selfDestruct: { noExitSkill: true },
  /** 血月使徒多活一夜之后出局 */
  bloodMoon: { noExitSkill: true },
} satisfies Record<string, Cause>;
