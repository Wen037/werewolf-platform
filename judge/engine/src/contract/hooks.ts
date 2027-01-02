import type { GameContext, GameView } from './game.ts';
import type { CampId, CauseId, Seat, SkillId, StepId, Window } from './types.ts';
import type { Skill } from './skill.ts';

// 每个时机一个小接口。技能实现哪几个，流程就在哪几个时机叫它。
// 不能用时，方法返回拒绝的代号，由界面翻译；能用就返回 null。

/** 夜里轮到这一步，玩家出手 */
export interface NightUsable {
  readonly required: boolean;
  /** 今晚是不是必须用，例如狼队的目标被限定时 */
  mustUse(g: GameView, me: Seat): boolean;
  readonly pick: number;
  /** 封锁弹不回来，照样落在选的人身上 */
  readonly direct: boolean;
  /** 要另外选的东西，现在能选哪些 */
  choicesFor(g: GameView, me: Seat): readonly string[];
  /** 固定在哪一步用 */
  readonly step?: StepId;
  /** 队伍全部出局后才顶替上来，之前在那一步不睁眼 */
  readonly replacesTeam: boolean;
  /** 现在能不能用 */
  refusal(g: GameView, me: Seat): string | null;
  /** 能不能选这个人 */
  refusesTarget(g: GameView, me: Seat, target: Seat): string | null;
  /** 检查并使用 */
  perform(g: GameContext, me: Seat, targets: Seat[], choice?: string): void;
}

/** 几个人一起决定，时间到之前可以改，可以选空 */
export interface TeamUsable {
  /** 整队现在能不能用 */
  teamRefusal(g: GameView, members: Seat[]): string | null;
  /** 能不能选这个人 */
  refusesTarget(g: GameView, target: Seat): string | null;
  settle(g: GameContext, votes: Record<Seat, Seat | null>): void;
}

export type DayResult =
  /** 这些人出局，然后继续发言或入夜 */
  | { out: Seat[]; then: 'speech' | 'night' }
  /**
   * 本人以这个死因出局，打断白天，立即入夜；在竞选中则按吞警徽规则处理。
   * seat：换成这个人出局。log：公开记录的名字，不写就是操作的名字。takes：同时带走一人，本人夜里已经因为不许发动技能的死因死亡，或者对方不会出局时，带不走。
   */
  | { interrupt: CauseId; seat?: Seat; log?: string; takes?: { seat: Seat; cause: CauseId; log: string } }
  /** 什么都不打断，继续现在的阶段 */
  | { stays: true }
  /** 刚才的投票作废：本人再发言一次，然后重投 */
  | { rewinds: true }
  /** 继续发言；发言结束后，由本人用这个技能代替放逐投票。当天不能打断白天。 */
  | { verdict: SkillId };

/** 白天主动用 */
export interface DayUsable {
  readonly windows: Window[];
  readonly needsTarget: boolean;
  /** 能不能选自己 */
  readonly self: boolean;
  /** 会不会打断白天。当天已经定下由谁代替放逐投票时，不能再打断。 */
  readonly breaksDay: boolean;
  /** 昨夜的结果还压着时，要先结算、公布昨夜，再执行 */
  readonly settlesFirst: boolean;
  /** 能不能选这个人 */
  refusesTarget(g: GameView, me: Seat, target: Seat): string | null;
  dayRefusal(g: GameView, me: Seat): string | null;
  useByDay(g: GameContext, me: Seat, target: Seat): DayResult;
}

/** 本人出局后用。返回因此出局的人。 */
export interface ExitUsable {
  useOnExit(g: GameContext, me: Seat, target: Seat): Seat[];
}

/** 代替放逐投票时用。返回因此出局的人。 */
export interface VerdictUsable {
  useAsVerdict(g: GameContext, me: Seat, target: Seat): Seat[];
}

/** 本人出局的一刻：还有谁跟着出局 */
export interface DeathListener {
  onDeath(g: GameContext, me: Seat, cause: CauseId): { seat: Seat; cause: CauseId }[];
}

/** 本人将被放逐：返回 true 就留在场上 */
export interface ExileListener {
  onExile(g: GameContext, me: Seat): boolean;
}

/** 放逐投票再次平票：返回 true 就由本人出局 */
export interface TieListener {
  onTie(g: GameContext, me: Seat): boolean;
}

/** 放逐投票计票时，给一些人各加一票。出局的人留下的也算。 */
export interface VoteAdder {
  extraVotes(g: GameView, me: Seat): Seat[];
}

/** 本人将要出局：返回 true 就先留在场上 */
export interface DeathDelayer {
  delays(g: GameContext, me: Seat, cause: CauseId): boolean;
}

/** 白天发言完，放逐投票之前。返回因此出局的人。 */
export interface TalkEndListener {
  onTalkEnd(g: GameContext, me: Seat): Seat[];
}

/** 警长竞选被打断，昨夜的死讯马上要公布。返回因此出局的人，和昨夜的死讯一起公布。 */
export interface ElectionBreakListener {
  onElectionBreak(g: GameContext, me: Seat): Seat[];
}

/** 入夜之前。返回因此出局的人。 */
export interface DuskListener {
  onDusk(g: GameContext, me: Seat): Seat[];
}

/** 昨夜的死讯公布之后。died：本人就在其中。 */
export interface NewsListener {
  onNews(g: GameContext, me: Seat, died: boolean): void;
}

/** 夜里被别人的技能选中 */
export interface TargetedListener {
  onTargeted(g: GameContext, me: Seat, skill: SkillId, by: Seat): void;
}

/** 入夜的一刻，第一个人睁眼之前 */
export interface NightfallListener {
  onNightfall(g: GameContext, me: Seat): void;
}

/** 本人在场时，昨夜的结果等白天发言完才结算、公布 */
export interface Withholder {
  withholds(g: GameView, me: Seat): boolean;
}

/** 全部人行动完、开始结算之前 */
export interface NightEndListener {
  onNightEnd(g: GameContext, me: Seat): void;
}

/**
 * 天亮时公布一件事，每天都公布：在场的人里有一个答是，就公布是；都答不是，或者有这个技能的人都出局了，就公布不是。
 * 在夜晚结算之前问，所以当夜出局的人还算在场。
 */
export interface OmenTeller {
  omen(g: GameView, me: Seat): boolean;
}

/** 有人被代替放逐的技能指定出局之后 */
export interface VerdictListener {
  onVerdict(g: GameContext, me: Seat, target: Seat): void;
}

/** 停用原来的技能：返回仍然保留的技能；null 就是不停用 */
export interface SkillReplacer {
  keepsOnly(g: GameView, me: Seat): SkillId[] | null;
}

/** 接口在运行时不存在，用方法名判断技能实现了哪个接口 */
const has = <T>(method: keyof T & string) => (k: Skill): k is Skill & T => method in k;
export const isNightUsable = has<NightUsable>('perform');
export const isTeamUsable = has<TeamUsable>('settle');
export const isDayUsable = has<DayUsable>('useByDay');
export const isExitUsable = has<ExitUsable>('useOnExit');
export const isVerdictUsable = has<VerdictUsable>('useAsVerdict');
export const isDeathListener = has<DeathListener>('onDeath');
export const isExileListener = has<ExileListener>('onExile');
export const isTieListener = has<TieListener>('onTie');
export const isVoteAdder = has<VoteAdder>('extraVotes');
export const isDeathDelayer = has<DeathDelayer>('delays');
export const isTalkEndListener = has<TalkEndListener>('onTalkEnd');
export const isElectionBreakListener = has<ElectionBreakListener>('onElectionBreak');
export const isDuskListener = has<DuskListener>('onDusk');
export const isNewsListener = has<NewsListener>('onNews');
export const isTargetedListener = has<TargetedListener>('onTargeted');
export const isNightfallListener = has<NightfallListener>('onNightfall');
export const isWithholder = has<Withholder>('withholds');
export const isNightEndListener = has<NightEndListener>('onNightEnd');
export const isOmenTeller = has<OmenTeller>('omen');
export const isVerdictListener = has<VerdictListener>('onVerdict');
export const isSkillReplacer = has<SkillReplacer>('keepsOnly');

/** 夜里大家一起看手机的一步：没有技能，每个存活的人都收到一条只有自己能看的通知 */
export interface NightNotice {
  info(g: GameView, me: Seat): Record<string, unknown>;
}

/**
 * 胜利条件。每有人出局就判定一次，先达成的先赢，之后不再改变。
 * 同一刻同时达成多个条件，排在前面的赢。
 */
export interface WinCondition {
  readonly camp: CampId;
  /** 每夜结算完也要判定，不用等有人出局 */
  readonly atNightEnd?: true;
  reached(g: GameView): boolean;
}

/** 一条加分或扣分。key 对应分值表，也用来在界面上显示原因。 */
export interface ScoreItem {
  seat: Seat;
  key: string;
  /** 因为谁 */
  target?: Seat;
  /** 第几夜或第几天；胜负分没有 */
  night?: number;
  day?: number;
}

/** 计分规则：游戏结束后看一遍整局，列出谁得哪些分 */
export interface ScoreRule {
  items(g: GameView): ScoreItem[];
}
