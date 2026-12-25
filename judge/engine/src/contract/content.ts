import type { NightNotice, ScoreRule, WinCondition } from './hooks.ts';
import type { Role } from './role.ts';
import type { Skill } from './skill.ts';
import type { BoardConfig, CampId, CauseId, ComboId, GroupId, RoleId, RuleValue, SkillId, StepId } from './types.ts';

/** 死因 */
export interface Cause {
  /** 因此出局的人不能发动出局技能 */
  noExitSkill?: boolean;
  /** 因此出局的人，另外得到这个出局技能，不受 noExitSkill 限制 */
  gives?: SkillId;
  /** 限时免疫（GameContext.protect）挡不住 */
  unstoppable?: boolean;
  /** 一次掉光手上所有的牌 */
  takesAllCards?: boolean;
  /** 当场出局：排在那之后才发生的伤害前面结算 */
  immediate?: boolean;
}

/** 组合：每人几张牌时，看手牌算出来的身份，发牌时定下 */
export interface Combo {
  fits(cards: Role[]): boolean;
  /** 改变身份类别，胜负按它数人 */
  group?: GroupId;
  /** 夜里在哪一步多出哪些技能 */
  night?: Record<StepId, Skill[]>;
}

/** 板子可以调的一项规则 */
export interface Option {
  values: readonly RuleValue[];
  /** 没有指定时的默认值，可以按人数决定 */
  byDefault(players: number): RuleValue;
}

/** 交给流程的全部内容 */
export interface Content {
  /** 夜里按这里的先后结算，也就是行动的先后；它决定谁先达成胜利条件 */
  causes: Record<CauseId, Cause>;
  skills: Record<SkillId, Skill>;
  roles: Record<RoleId, Role>;
  combos: Record<ComboId, Combo>;
  /** 一个人有几张牌时算哪个阵营 */
  campOfCards(cards: Role[]): CampId;
  /** 夜间总顺序：所有角色的步骤都排在这里，每个板子取用得到的部分 */
  nightOrder: StepId[];
  /** 哪几步是大家一起看通知 */
  notices: Record<StepId, NightNotice>;
  options: Record<string, Option>;
  wins: Record<string, WinCondition>;
  defaultWins: string[];
  /** 默认分值 */
  points: Record<string, number>;
  scoring: ScoreRule[];
  boards: Record<string, BoardConfig>;
}
