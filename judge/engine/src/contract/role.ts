import type { Skill } from './skill.ts';
import type { CampId, CauseId, GroupId, RoleId, SkillId, StepId } from './types.ts';

/** 创建角色对象时要写的内容。只写用得到的部分。 */
export interface RoleSpec {
  /** 夜里在哪一步睁眼，那一步能用哪些技能 */
  night?: Record<StepId, Skill[]>;
  /** 白天、出局和被动技能 */
  skills?: Skill[];
  /** 查好坏时显示的阵营，不写就是真实阵营 */
  seenAs?: CampId;
  /** 本人看到的身份，不写就是真实身份 */
  selfRole?: RoleId;
  /** 不会因这些死因出局 */
  immune?: CauseId[];
  /** 不会被封技能 */
  sealProof?: boolean;
  /** 不能被这些技能选中，值是拒绝时的代号 */
  untargetable?: Record<SkillId, string>;
  /** 被模仿时，对方得到哪些技能 */
  mimicGives?: Skill[];
  /** 计分用：功能狼的招牌技能 */
  feature?: Skill[];
  /** 这个角色在场时多出来的胜利条件，排在板子的条件前面，例如第三方 */
  wins?: string[];
  /** 夜里和别人同时出局时，固定最后结算 */
  settlesLast?: boolean;
  /** 这张牌还没轮到用时，夜里就能用的技能（每人几张牌的板子） */
  waitingNight?: Record<StepId, Skill[]>;
  /** 谍影重重：在这些步骤睁眼就算猜对，那一步的技能换成这里写的。夜里没有事做的角色写自己的一步，好认出自己；别的板子没有这一步。 */
  joins?: Record<StepId, Skill[]>;
  /** 这张牌还没轮到用时，查好坏看不出它的阵营 */
  concealed?: boolean;
  /** 排手牌时固定放在最后 */
  alwaysLast?: boolean;
  /** 复刻牌：发牌时变成同一人的另一张牌 */
  copiesCard?: boolean;
  /** 被模仿时当作另一个角色，例如还没学过技能的觉醒隐狼当作小狼 */
  copiedAs?: RoleId;
  /** 顶替狼队带刀时，要等这些角色也都出局 */
  knifeAfter?: RoleId[];
  /** 要用扣在桌上的底牌（BoardConfig.buries） */
  usesBuried?: boolean;
}

/** 角色：阵营、类别，加上一组技能。子类只决定默认的阵营和类别，具体角色是对象。 */
export abstract class Role {
  abstract readonly camp: CampId;
  abstract readonly group: GroupId;
  readonly night: Record<StepId, Skill[]>;
  readonly skills: Skill[];
  readonly seenAs?: CampId;
  readonly selfRole?: RoleId;
  readonly immune: CauseId[];
  readonly sealProof: boolean;
  readonly untargetable: Record<SkillId, string>;
  readonly mimicGives: Skill[];
  readonly feature: Skill[];
  readonly wins: string[];
  readonly settlesLast: boolean;
  readonly waitingNight: Record<StepId, Skill[]>;
  readonly joins?: Record<StepId, Skill[]>;
  readonly concealed: boolean;
  readonly alwaysLast: boolean;
  readonly copiesCard: boolean;
  readonly copiedAs?: RoleId;
  readonly knifeAfter: RoleId[];
  readonly usesBuried: boolean;

  constructor(spec: RoleSpec = {}) {
    this.night = spec.night ?? {};
    this.skills = spec.skills ?? [];
    this.seenAs = spec.seenAs;
    this.selfRole = spec.selfRole;
    this.immune = spec.immune ?? [];
    this.sealProof = spec.sealProof ?? false;
    this.untargetable = spec.untargetable ?? {};
    this.mimicGives = spec.mimicGives ?? [];
    this.feature = spec.feature ?? [];
    this.wins = spec.wins ?? [];
    this.settlesLast = spec.settlesLast ?? false;
    this.waitingNight = spec.waitingNight ?? {};
    this.joins = spec.joins;
    this.concealed = spec.concealed ?? false;
    this.alwaysLast = spec.alwaysLast ?? false;
    this.copiesCard = spec.copiesCard ?? false;
    this.copiedAs = spec.copiedAs;
    this.knifeAfter = spec.knifeAfter ?? [];
    this.usesBuried = spec.usesBuried ?? false;
  }

  /** 夜里会睁眼的步骤 */
  steps(): StepId[] {
    return [...Object.keys(this.night), ...Object.keys(this.waitingNight)];
  }
  /** 这个角色提到的全部技能 */
  allSkills(): Skill[] {
    return [...Object.values(this.night).flat(), ...Object.values(this.waitingNight).flat(), ...Object.values(this.joins ?? {}).flat(), ...this.skills, ...this.mimicGives, ...this.feature];
  }
}

export class GodRole extends Role {
  readonly camp = 'good';
  readonly group = 'god';
}
export class VillagerRole extends Role {
  readonly camp = 'good';
  readonly group = 'villager';
}
export class WolfRole extends Role {
  readonly camp = 'wolf';
  readonly group = 'wolf';
}
/** 第三方：自己一个阵营 */
export class ThirdPartyRole extends Role {
  readonly camp: CampId;
  readonly group: GroupId;
  constructor(camp: CampId, spec: RoleSpec = {}) {
    super(spec);
    this.camp = camp;
    this.group = camp;
  }
}
