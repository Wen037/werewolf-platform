import type {
  CampId, CauseId, GameState, GroupId, Player, Right, RoleId, Seat, SkillId, StepId, Usage,
} from './types.ts';
import type { Role } from './role.ts';
import type { Skill } from './skill.ts';

/** 技能的一个目标。named 是玩家选的号码，seat 是实际落在谁身上；没人换过号码时两者相同。 */
export interface Target {
  seat: Seat;
  named: Seat;
}

/** 只读：查局面 */
export interface GameView {
  readonly s: Readonly<GameState>;
  at(seat: Seat): Readonly<Player>;
  roleOf(seat: Seat): Role;
  role(id: RoleId): Role;
  skill(id: SkillId): Skill;
  /** 还在手上的牌，现在用的排第一；出局的人没有 */
  hand(seat: Seat): Role[];
  campOf(seat: Seat): CampId;
  groupOf(seat: Seat): GroupId;
  /** 胜负算哪个阵营：跟随别人的算那个人的阵营 */
  sideOf(seat: Seat): CampId;
  /** 查好坏看到的阵营 */
  seenCamp(seat: Seat): CampId;
  /** 查具体身份看到的角色；模仿过就是模仿来的身份 */
  seenRole(seat: Seat): RoleId;
  isAlive(seat: Seat): boolean;
  /** 能不能被技能选中。翻牌留下的白猫不能；谍影重重里睁错眼的人，天亮才公布出局，但马上不能再被选。 */
  canChoose(seat: Seat): boolean;
  /** 开局有这类人，而且现在全部死亡 */
  allDead(kind: { camp?: CampId; group?: GroupId }): boolean;
  /** 本人拥有这个技能（不管现在有没有被停用） */
  has(seat: Seat, skill: SkillId): boolean;
  /** 还有没有活着的人拥有这个技能 */
  anyoneHas(skill: SkillId): boolean;
  /** 本人是不是狼队的人，也就是有几个人一起决定的技能（TeamSkill） */
  inTeam(seat: Seat): boolean;
  /** 狼队还有没有活着的人 */
  teamAlive(): boolean;
  /** 还轮不到本人顶替狼队带刀：狼队还有人活着，或者排在本人前面的狼还活着 */
  knifeWaits(seat: Seat): boolean;
  /** 本人用这个技能的记录 */
  usage(seat: Seat, skill: SkillId): Usage;
  /** 今晚被这个技能选中的人，按实际落点 */
  pickedTonight(skill: SkillId): Seat[];
  /** 今晚已经记下的某种伤害，返回出手时选的号码，按座位排序 */
  attacked(cause: CauseId): Seat[];
  /** 今晚选这个号码会落在谁身上。写了 by，就算上 mirror：可能落回 by 自己身上。 */
  aim(named: Seat, by?: Seat): Target;
  isProtected(seat: Seat, cause: CauseId): boolean;
  /** 今晚技能是否被封 */
  isSealed(seat: Seat): boolean;
}

/** 技能能对局面做的全部改变。by 是谁造成的，用来记功过。 */
export interface GameContext extends GameView {
  // 夜里先记下，天亮前统一结算
  attack(cause: CauseId, target: Target | Seat, by?: Seat): void;
  /** 替目标挡住这些死因。bounces 里的，挡下后还弹回动手的人 */
  shield(target: Target | Seat, blocks: CauseId[], by?: Seat, bounces?: CauseId[]): void;
  /** 救活因这些死因出局的人。和 shield 重叠就是奶死。 */
  heal(target: Target | Seat, cures: CauseId[], by?: Seat): void;
  /** 互换两个人的号码，只在今晚 */
  swap(a: Seat, b: Seat): void;
  /** 今晚 camp 的人对 target 用的技能，改为落在自己身上 */
  mirror(target: Target, camp: CampId, by: Seat): void;
  /** 取消昨夜对这个号码的伤害，只在昨夜还没有结算时有用 */
  undo(cause: CauseId, named: Seat, by: Seat): void;

  /** 立即出局，算上跟随的人，再判定胜负。传多个人就是同时出局，只判定一次。返回新出局的人。 */
  strike(target: Seat | Seat[], cause: CauseId, by?: Seat): Seat[];
  /** 延后出局：下一次夜间结算的最后才出局 */
  doom(seat: Seat, cause: CauseId): void;
  /** 从现在到下一次入夜之前，不会因这些死因出局；不写就是全部免疫。不算守护，不会奶死。 */
  protect(seat: Seat, causes?: CauseId[], by?: Seat): void;
  /** 觉醒守卫的盾：什么死因都挡得住，写了 unstoppable 的也一样 */
  ward(seat: Seat, by: Seat): void;

  /** 得到一个技能 */
  grant(seat: Seat, skill: SkillId, when?: GrantOptions): void;
  /** 封住技能，默认今晚；1 是下一夜 */
  seal(seat: Seat, nightsLater?: number): void;
  /** 改变阵营和类别 */
  convert(seat: Seat, camp: CampId, group: GroupId): void;
  /** 之后被查具体身份时显示成这个角色 */
  disguise(seat: Seat, role: RoleId): void;
  /** 胜负改为跟随另一个人 */
  follow(seat: Seat, leader: Seat): void;
  /** 失去这些资格 */
  revoke(seat: Seat, rights: Right[]): void;
  /** 直接拿到警徽，已经流失也可以；没有警长的板子不生效 */
  takeBadge(seat: Seat): void;
  /** 当众翻牌，亮出真实身份 */
  reveal(seat: Seat): void;
  /** 阵营已经公开，例如决斗之后 */
  markKnown(seat: Seat): void;

  /** 记下用过一次 */
  record(seat: Seat, skill: SkillId, targets: Target[]): void;
  /** 可重放的随机数，0 到 max-1 */
  random(max: number): number;
  log(isPublic: boolean, type: string, data?: Record<string, unknown>): void;
}

export interface GrantOptions {
  /** 夜里在哪一步用；不写就在得到它的那一步 */
  step?: StepId;
  /** 当晚就能用；默认夜间技能从下一夜起，其他立即 */
  now?: boolean;
  /** 能用几个昼夜，不写就一直有 */
  rounds?: number;
}
