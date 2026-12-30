/** 纯数据：对局状态、板子、玩家操作。全部可以直接存成 JSON。 */

export type Seat = number;
/** 阵营：决定和谁一起赢，例如 good、wolf，以及第三方 */
export type CampId = string;
/** 身份类别：屠边时按它数人，例如 god、villager、wolf */
export type GroupId = string;
export type RoleId = string;
export type SkillId = string;
export type CauseId = string;
/** 夜里睁眼的一步，例如 wolves、witch */
export type StepId = string;
/** 资格：投票、被投、持有警徽、被技能选中 */
export type Right = 'vote' | 'beVoted' | 'badge' | 'beChosen';
/** 白天可以用技能的时段 */
export type Window = 'election' | 'speech' | 'pk' | 'revote' | 'dusk' | 'rescue';
/** 按手上几张牌算出来的组合，例如两张都是平民 */
export type ComboId = string;
export type RuleValue = string | number | boolean;

/** 流程自己要用的规则。角色用到的规则（例如女巫自救）由内容另外声明。 */
export interface Rules {
  /** 有没有警长 */
  sheriff: boolean;
  /** 警长放逐投票算几票 */
  sheriffVotes: number;
  /** 又守又救算不算奶死 */
  guardSaveClash: boolean;
  /** 代替放逐投票的人超时没有指定：disqualify 判违规离场，noExile 不处罚 */
  verdictTimeout: 'disqualify' | 'noExile';
  /** 竞选中第几次自爆吞掉警徽：双曝 2，单曝 1 */
  badgeLostAtSelfDestruct: number;
  /** 谍影重重：不知道自己的身份，只看到下家的。从白天开始；夜里觉得自己是谁，才在那一步睁眼。旧对局没有这一项。 */
  guessRoles: boolean;
  [option: string]: RuleValue;
}

/** 板子。只有 roles 必填，玩家自定义的板子也是这个格式。人数是 roles 减去扣下的牌，再除以每人几张牌。 */
export interface BoardConfig {
  roles: RoleId[];
  /** 每组里随机抽一张扣在桌上，不发给人，例如盗宝大师的三张底牌。这些牌也写在 roles 里。 */
  buries?: RoleId[][];
  /** 每人几张牌，也就是几条命；不写就是 1 */
  cardsEach?: number;
  /** 发牌后要有人凑成这些组合，写几次就至少几个人，否则重新发牌 */
  mustDeal?: ComboId[];
  /** 发牌后不能有人凑成这些组合，否则重新发牌 */
  mustNotDeal?: ComboId[];
  /** 和默认值不同的规则 */
  rules?: Record<string, RuleValue>;
  /** 胜利条件，不写就用默认的 */
  wins?: string[];
  /** 夜间顺序，不写就按总顺序排 */
  night?: StepId[];
  /** 和默认值不同的分值 */
  points?: Record<string, number>;
}

// ── 对局状态（可以直接存成 JSON） ──

export interface Usage {
  /** 用过几次 */
  times: number;
  /** 选过的全部目标 */
  targets: Seat[];
  /** 最近一次选的目标 */
  last: Seat[];
  /** 最近一次实际落在谁身上；没有换过号码就和 last 一样 */
  hit: Seat[];
  /** 最近一次在第几夜 */
  lastRound: number;
}

/** 手上的一张牌。copied：原本是复刻牌，role 是复刻到的身份。 */
export interface Card {
  role: RoleId;
  copied: boolean;
}

/** 掉了的一张牌，人还在场 */
export interface LostCard {
  role: RoleId;
  copied: boolean;
  causes: CauseId[];
  night?: number;
  day?: number;
  /** 掉牌时的出局技能，等公布后处理 */
  exit: ExitState;
}

export interface Player {
  seat: Seat;
  /** 现在用的这张牌的身份 */
  role: RoleId;
  /** 还在手上的牌，按使用顺序，第一张就是 role。通常只有一张。 */
  cards: Card[];
  /** 掉了的牌 */
  lost: LostCard[];
  combos: ComboId[];
  /** 违规离场：人走了，角色还活着，要被刀或被放逐才出局。可选的技能、投票都不发动，必须用的技能（NightSkill.required）由系统随机；警徽留在他那里。 */
  absent: boolean;
  /** 谍影重重：在哪一步睁过眼，对不对。一局只有一次，睁对了以后每晚照常行动。 */
  opened?: { step: StepId; right: boolean };
  /** 结算上是否存活，也就是还有没有牌。夜里死亡的人在这里已经是 false。 */
  alive: boolean;
  /** 出局是否已公布。alive=false 且 out=false 就是「已死亡、未公布」。 */
  out: boolean;
  /** 什么时候公布出局的：第几个出局，那时日志有多长，哪一天，是不是昨夜出局。遗言只看这里，不看怎么出局。 */
  left?: { order: number; at: number; round: number; night: boolean };
  /** 现在这张牌的死因 */
  causes: CauseId[];
  usage: Record<SkillId, Usage>;
  /** 后来得到的技能。step 是夜里用它的那一步，白天和被动技能为 null。 */
  granted: { skill: SkillId; step: StepId | null; from: number; to: number | null }[];
  /** 限时免疫：只在第 round 个昼夜有效，causes 为 null 就是全部死因 */
  /** byDay：白天才得到的，挡不住昨夜的伤害 */
  protections: { round: number; causes: CauseId[] | null; by: Seat | null; byDay?: true; absolute?: true }[];
  disguise: RoleId | null;
  /** 胜负跟随谁；null 就是随自己的阵营 */
  follows: Seat | null;
  revoked: Right[];
  /** 改变后的阵营和类别；null 就是角色本来的 */
  turned: { camp: CampId; group: GroupId } | null;
  /** 在这些夜里技能被封 */
  sealed: number[];
  /** 身份或阵营已经当众公开 */
  known: boolean;
}

export interface NightRecord {
  /** aimed 是出手时选的号码，target 是实际落在谁身上 */
  attacks: { cause: CauseId; target: Seat; aimed: Seat; by: Seat[] }[];
  shields: { target: Seat; blocks: CauseId[]; by: Seat | null; bounces?: CauseId[] }[];
  heals: { target: Seat; cures: CauseId[]; by: Seat | null }[];
  /** 今晚互换号码的人 */
  swaps: [Seat, Seat][];
  /** 今晚 camp 的人对 seat 用的技能，改为落在自己身上。by 是谁弄的。旧对局没有这一项。 */
  mirrors?: { seat: Seat; camp: CampId; by: Seat }[];
  teamVotes: Record<SkillId, Record<Seat, Seat | null>>;
  /** 今晚用过的「座位:组」 */
  groups: string[];
}

/** 为什么不能发动出局技能：sealed 是当晚被封（例如被恐惧），其余是死因（例如 poison）。加新死因时标上 noExitSkill，原因自动就有 */
export type BlockReason = 'sealed' | CauseId;
/** 出局的一刻，出局技能能不能发动 */
export interface ExitState {
  /** 还能发动的出局技能 */
  skills: SkillId[];
  /** 本来有出局技能，却不能发动的原因；没有就是空的 */
  blocked: BlockReason[];
}

export interface ExitEntry extends ExitState {
  seat: Seat;
  hasBadge: boolean;
  /** 大家都知道他不能发动技能，例如自爆，所以不用为他问 */
  known?: true;
}

type Votes = Record<Seat, Seat | null>;
/** 出局的事处理完去哪里 */
export type Then = 'speech' | 'vote' | 'night';
/** 现在是哪个阶段。只是数据，规则在 core/phases 里对应的类。 */
export type PhaseData =
  /** 每人几张牌的板子：首夜之前，各自排好使用顺序 */
  | { kind: 'arrange' }
  | { kind: 'night'; step: number }
  | { kind: 'signup'; answers: Record<Seat, boolean> }
  /** 警上发言，可以退水 */
  | { kind: 'campaign' }
  | { kind: 'sheriffVote'; votes: Votes }
  /** 出局技能。每次有人出局都会进入，不论他有没有技能。 */
  | { kind: 'skills'; entries: ExitEntry[]; then: Then }
  | { kind: 'speech' }
  /** 代替放逐投票：由 seat 用 skill 指定一人 */
  | { kind: 'verdict'; seat: Seat; skill: SkillId }
  /** again：退回以后重投的 */
  | { kind: 'exileVote'; round: 1 | 2; candidates: Seat[]; voters: Seat[]; votes: Votes; again?: true }
  /** 当天第一次放逐投票的票数出来了，结果还没有生效：有角色能退回重投。top 是最高票的人。 */
  | { kind: 'revote'; top: Seat[] }
  /** 退回以后，重投之前，这个人再发言一次 */
  | { kind: 'plea'; seat: Seat }
  /** 平票的人发言，之后第二轮投票 */
  | { kind: 'exilePk'; tied: Seat[] }
  /** 放逐投票的结果都处理完了，入夜之前。板子上有角色在这时能用技能才会有。 */
  | { kind: 'dusk' }
  /**
   * 昨夜的结果还压着，马上要结算和公布：最后的救人机会。pending 是有人要打断白天，等公布时再执行；from 是他当时的阶段。
   * 没有人打断时两项都是 null，公布完就投票。
   */
  | { kind: 'rescue'; pending: SkillAction | null; from: PhaseData | null }
  | { kind: 'ended' };

export interface Election {
  status: 'pending' | 'running' | 'suspended' | 'done';
  signedUp: Seat[];
  withdrawn: Seat[];
  candidates: Seat[];
  round: 1 | 2;
  selfDestructs: number;
}

export interface LogEvent {
  night?: number;
  day?: number;
  /** public 可以当场播报；其余只能在复盘里显示 */
  public: boolean;
  type: string;
  [key: string]: unknown;
}

/** 功过：谁让谁出局，或谁让谁免于出局 */
export interface Deed {
  by: Seat;
  /** out 让人出局；saved 守住了人；healed 用药救活了人 */
  kind: 'out' | 'saved' | 'healed';
  target: Seat;
  cause: CauseId;
  night?: number;
  day?: number;
}

/** 单独睁眼的时段：number 是第几个，例如预言家1；seat 是谁 */
export interface Turn {
  step: StepId;
  number: number;
  seat: Seat;
}

export interface GameState {
  /** 预设板子的名字；自定义板子为 custom */
  board: string;
  /** 这一局夜里依次走的步骤；分成几个时段的，写成 seer1、seer2 */
  steps: StepId[];
  /** 扣在桌上的底牌。只能给用得到的人看。没有扣牌的板子和旧对局没有这一项。 */
  buried?: RoleId[];
  /** 分开睁眼的时段。有人看到的不是自己的真身份时，看到同一身份的人不能同时睁眼。只能留在服务器。 */
  turns: Record<StepId, Turn>;
  wins: string[];
  rules: Rules;
  seed: number;
  /** 发言顺序单独的随机种子 */
  speakingSeed: number;
  players: Player[];
  /** 第几夜；白天沿用同一个数字。从白天开始的板子，第一夜之前的白天是 0。 */
  round: number;
  phase: PhaseData;
  /** 现在的发言顺序。chosenBy 是还能选方向的警长，他不选就按现在这个顺序；其他情况为 null。dead 是从他旁边开始的死者，没有就是从警长旁边开始，或者随机。 */
  speaking: { for: 'campaign' | 'speech'; day: number; order: Seat[]; clockwise: boolean; chosenBy: Seat | null; dead?: Seat } | null;
  night: NightRecord;
  /** 夜里死亡或掉牌、还没公布的座位 */
  unannounced: Seat[];
  /** 延后出局：下一次夜间结算的最后出局 */
  doomed: { seat: Seat; cause: CauseId }[];
  announced: boolean;
  /** 昨夜还没有结算，等白天发言完才结算、公布。旧对局没有这一项。 */
  withheld?: boolean;
  /** 胜负一旦产生就不再改变；夜里产生的要等公布死讯才宣布 */
  /** 到昨夜为止连续几个平安夜。旧对局没有这一项。 */
  quietNights?: number;
  winner: CampId | null;
  /** 获胜的玩家，游戏结束时填写 */
  winners: Seat[];
  sheriff: Seat | null;
  badgeLost: boolean;
  election: Election;
  /** 今天由谁用什么技能代替放逐投票 */
  verdict: { seat: Seat; skill: SkillId } | null;
  /** 最近一个白天被放逐的人 */
  exiledToday: Seat | null;
  /** 分值表 */
  points: Record<string, number>;
  deeds: Deed[];
  log: LogEvent[];
}

// ── 玩家操作 ──

/** 指定下一次随机的发言顺序，测试和重放用 */
export interface SpeakingPick {
  first: Seat;
  clockwise: boolean;
}

/** 流程自带的操作，和角色无关 */
export type FlowAction =
  /** 排手牌：order 是现在每张牌的位置，例如 [1, 0] 是对调 */
  | { type: 'arrange'; seat: Seat; order: number[] }
  | { type: 'signup'; seat: Seat; join: boolean }
  | { type: 'withdraw'; seat: Seat }
  | { type: 'vote'; seat: Seat; target: Seat | null }
  | { type: 'badge'; seat: Seat; target: Seat | null }
  /** 警长选发言方向，一天一次；不选就随机一边。clockwise 是从左边、号码往上的下一位开始 */
  | { type: 'direction'; seat: Seat; clockwise: boolean }
  /** 当前阶段时间到。由服务器计时器发出，不属于任何玩家。 */
  | { type: 'next'; speaking?: SpeakingPick };

/** 用技能。type 是技能的 action，例如 poison。 */
export interface SkillAction {
  type: string;
  seat: Seat;
  /** null 表示空刀或放弃开枪；自爆不用填 */
  target?: Seat | null;
  /** 一次选几个人的技能用这个 */
  targets?: Seat[];
  /** 要另外选一样东西的技能用这个，例如奇迹商人送哪种技能 */
  choice?: string;
}

/** 谍影重重：夜里觉得自己是现在叫到的身份，所以睁眼 */
export const OPEN_EYES = 'openEyes';

export type Action = FlowAction | SkillAction;
export const FLOW_ACTIONS = ['arrange', 'signup', 'withdraw', 'vote', 'badge', 'direction', 'next'] as const;
export const isFlowAction = (a: Action): a is FlowAction => (FLOW_ACTIONS as readonly string[]).includes(a.type);
