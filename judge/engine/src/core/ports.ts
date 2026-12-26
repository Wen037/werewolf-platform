import type {
  Cause, CauseId, Content, Deed, ExitState, GameContext, GameState, PhaseData, Player, Right, Seat, Skill, SkillId, Then,
} from '../contract/index.ts';

/**
 * 流程内部各个服务之间的接口。每个服务只写自己要用的几个，不认识 Match 和别的服务类，
 * 所以可以单独替换、单独测试。Match 负责把它们装在一起。
 */

/** 一局的状态和查询 */
export interface MatchBase {
  readonly s: GameState;
  readonly content: Content;
  readonly context: GameContext;
  at(seat: Seat): Player;
  living(): Player[];
  present(): Seat[];
  can(seat: Seat, right: Right): boolean;
  owned(seat: Seat): Skill[];
  /** 谍影重重：还没有猜对自己是谁 */
  unaware(seat: Seat): boolean;
  skillsOf(seat: Seat): Skill[];
  listeners<T extends Skill>(is: (k: Skill) => k is T): { seat: Seat; skill: T }[];
  skill(id: SkillId): Skill;
  cause(id: CauseId): Cause;
  now(): { night: number } | { day: number };
  log(isPublic: boolean, type: string, data?: Record<string, unknown>): void;
  exitState(seat: Seat, atNight: boolean): ExitState;
  /** 掉一张牌，换用下一张 */
  loseCard(seat: Seat): void;
  /** 还在场，也没有被取消投票资格 */
  canVote(seat: Seat): boolean;
  go(phase: PhaseData): void;
}

export interface Judge {
  check(): void;
  nightOver(): void;
  winners(): Seat[];
}
export interface Deaths {
  strike(target: Seat | Seat[], cause: CauseId, by?: Seat[]): Seat[];
  protections(seat: Seat, cause: CauseId): Player['protections'];
  deed(kind: Deed['kind'], target: Seat, cause: CauseId, by: (Seat | null)[]): void;
}
export interface Elections {
  open(): void;
  interruptedBy(seats: Seat[], answers?: Record<Seat, boolean>): void;
}
export interface Exits {
  announce(then: Then, alsoOut?: Seat[]): void;
  leave(seats: Seat[], then: Then, atNight?: Seat[]): void;
}
export interface Flow {
  /** 白天结束：入夜之前还有人能用技能就先等他们 */
  dusk(): void;
  startNight(): void;
  vote(): void;
  end(): void;
}
export interface Speaking {
  campaign(candidates: Seat[]): void;
  day(): void;
}
