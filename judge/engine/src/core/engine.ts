import {
  isExitUsable, isFlowAction, isNightUsable, isTeamUsable, need, type Action, type BoardConfig, type CampId, type Card, type ComboId, type Content, type ExitState, type GameState, type RoleId, type RuleValue, type Seat, type Skill, type StepId,
} from '../contract/index.ts';
import { boardProblems, checkContent, completeBoard } from './board.ts';
import { Match } from './match.ts';
import { emptyNight } from './night-resolver.ts';
import { phaseOf } from './phases/index.ts';
import { bury, combosOf, deal, splitTurns } from './deal.ts';
import { ScoreKeeper, type SeatScore } from './score-keeper.ts';

export interface NewGame<Board extends string = string> {
  /** 预设板子的名字，或玩家自定义的板子 */
  board: Board | BoardConfig;
  /** 随机种子。正式对局请用 crypto.getRandomValues 生成，并且不要发给玩家。 */
  seed: number;
  /** 指定每个座位的身份，测试用；不传就洗牌。每人几张牌时，按座位连着写。有底牌的板子，没写到的牌就是底牌。 */
  roles?: RoleId[];
  /** 开局前临时改的规则 */
  rules?: Record<string, RuleValue>;
}

/** 到了狼人那一步顶替队伍刀人。额外狼刀在本人自己那一步用，不算。 */
const takesOver = (k: Skill) => isNightUsable(k) && k.replacesTeam && k.step !== undefined;

/** 唯一入口。装上一套内容（角色、技能、板子）就能用，自己不存对局。 */
export class Engine<Board extends string = string> {
  private readonly content: Content;
  constructor(content: Content & { boards: Record<Board, BoardConfig> }) {
    checkContent(content);
    this.content = content;
  }

  /** 自定义板子有什么问题；空数组就可以开局 */
  boardProblems(b: BoardConfig) {
    return boardProblems(this.content, b);
  }

  newGame({ board, seed, roles, rules }: NewGame<Board>): GameState {
    const preset: BoardConfig = typeof board === 'string' ? this.content.boards[board] : board;
    const b = { ...preset, rules: { ...preset.rules, ...rules } };
    need(this.boardProblems(b).length === 0, 'badBoard');
    const full = completeBoard(this.content, b);
    const s: GameState = {
      board: typeof board === 'string' ? board : 'custom',
      ...full,
      turns: {},
      deeds: [],
      seed,
      speakingSeed: seed ^ 0x5bd1e995,
      speaking: null,
      players: [],
      round: 1,
      phase: (b.cardsEach ?? 1) > 1 ? { kind: 'arrange' } : { kind: 'night', step: 0 },
      night: emptyNight(),
      unannounced: [],
      doomed: [],
      announced: false,
      winner: null,
      winners: [],
      sheriff: null,
      badgeLost: false,
      election: { status: full.rules.sheriff ? 'pending' : 'done', signedUp: [], withdrawn: [], candidates: [], round: 1, selfDestructs: 0 },
      verdict: null,
      exiledToday: null,
      log: [],
    };
    const buried = bury(s, b, roles);
    if (buried.length) s.buried = buried;
    s.players = deal(this.content, s, b, roles, buried).map((cards, i) => ({
      seat: i + 1, role: cards[0].role, cards, lost: [], combos: combosOf(this.content, cards), absent: false,
      alive: true, out: false, causes: [], usage: {}, granted: [], protections: [], disguise: null, follows: null,
      revoked: [], turned: null, sealed: [], known: false,
    }));
    splitTurns(this.content, s);
    const m = new Match(this.content, s);
    if (full.rules.guessRoles) {
      // 从白天开始：先发言、投票，再进第一夜
      s.round = 0;
      s.phase = { kind: 'speech' };
      m.speaking.day();
    } else if (s.phase.kind === 'night') m.flow.nightfall();
    return s;
  }

  /** 不修改传入的状态，返回新状态；操作不合法就抛 RuleError。 */
  apply(state: GameState, a: Action): GameState {
    const m = new Match(this.content, structuredClone(state));
    const ph = m.s.phase;
    const phase = phaseOf(ph);
    need(ph.kind !== 'ended', 'gameOver');
    if (isFlowAction(a) && a.type === 'next') {
      m.speaking.pick = a.speaking;
      phase.onTimeout(m, ph);
    } else {
      need(m.at(a.seat), 'badSeat');
      need(!m.at(a.seat).absent, 'absent');
      if (isFlowAction(a)) phase.onFlow(m, ph, a);
      else phase.onSkill(m, ph, a);
    }
    return m.s;
  }

  /** 夜里轮到自己时，本人能看到的信息；没轮到就是 null。只能发给本人。 */
  nightInfo(s: GameState, seat: Seat): Record<string, unknown> | null {
    if (s.phase.kind !== 'night' || s.players[seat - 1].absent) return null;
    const m = new Match(this.content, s);
    const step = s.steps[s.phase.step];
    const notice = this.content.notices[step];
    if (notice) return m.at(seat).alive ? notice.info(m.context, seat) : null;
    // 队伍还在，顶替队伍的人这一步不睁眼
    const asleep = (k: Skill) => isNightUsable(k) && k.replacesTeam && m.context.knifeWaits(seat);
    const mine = m.at(seat).alive ? m.skillsAt(seat, step).filter((k) => !asleep(k)) : [];
    if (!mine.length) return null;
    // 技能被封：只告诉他被封了。本来就没有技能可用的人不提示。
    const sealed = m.context.isSealed(seat) && !mine.every((k) => k.spent(m.context, seat));
    const shown = sealed ? mine.filter(isTeamUsable) : mine;
    return Object.assign(sealed ? { sealed: true } : {}, ...shown.map((k) => k.info(m.context, seat)));
  }

  /** 本人看到的身份；可能不是真实身份 */
  selfRole(s: GameState, seat: Seat): RoleId {
    const { role } = s.players[seat - 1];
    return this.content.roles[role].selfRole ?? role;
  }

  /** 谍影重重：本人看到的下家身份；别的板子是 null。只能发给本人。 */
  neighbour(s: GameState, seat: Seat): { seat: Seat; role: RoleId } | null {
    if (!s.rules.guessRoles) return null;
    const next = s.players[seat % s.players.length];
    return { seat: next.seat, role: next.role };
  }

  /** 谍影重重：夜里这一步，本人能不能选择睁眼。睁过一次就不再问。只能发给本人。 */
  mayOpen(s: GameState, seat: Seat): boolean {
    const p = s.players[seat - 1];
    return this.asksToOpen(s) && p.alive && !p.absent && !p.opened;
  }

  /** 谍影重重：夜里这一步，要不要先问大家谁觉得是自己。狼人自己单独的步骤不问，只叫已经猜对的人。 */
  asksToOpen(s: GameState): boolean {
    return s.phase.kind === 'night' && new Match(this.content, s).asksToOpen(s.steps[s.phase.step]);
  }

  /** 本人还在手上的牌、掉了的牌和组合，只能发给本人。每人一张牌的板子用 selfRole 就够了。 */
  hand(s: GameState, seat: Seat): { cards: Card[]; lost: Card[]; combos: ComboId[] } {
    const { cards, lost, combos, alive } = s.players[seat - 1];
    if (new Match(this.content, s).unaware(seat)) return { cards: [], lost: [], combos: [] };
    const shown = (role: RoleId) => this.content.roles[role].selfRole ?? role;
    return { cards: alive ? cards.map((c) => ({ ...c, role: shown(c.role) })) : [], lost: lost.map(({ role, copied }) => ({ role: shown(role), copied })), combos };
  }

  /** 现在走到夜里哪一步。number 是第几个时段，例如预言家1；不分时段就是 null。可以公开播报。 */
  nightStep(s: GameState): { step: StepId; number: number | null } | null {
    if (s.phase.kind !== 'night') return null;
    const id = s.steps[s.phase.step];
    return { step: s.turns[id]?.step ?? id, number: s.turns[id]?.number ?? null };
  }

  /** 本人在哪一步的第几个时段睁眼，例如预言家2；不分时段就是 null。只能发给本人，不代表真假。 */
  myTurn(s: GameState, seat: Seat): { step: StepId; number: number } | null {
    const t = Object.values(s.turns).find((x) => x.seat === seat);
    return t ? { step: t.step, number: t.number } : null;
  }

  /**
   * 出局技能阶段，本人的出局技能（例如开枪）能不能发动；没有出局技能就是 null。
   * blocked 是不能发动的原因：sealed 是被恐惧，poison 是被毒，其余是别的死因。只能发给本人，不公布。
   * 公布出局之前一直是 null，本人不会提前知道自己中了毒。
   */
  exitStatus(s: GameState, seat: Seat): ExitState | null {
    if (s.phase.kind !== 'skills') return null;
    const mine = s.phase.entries.filter((e) => e.seat === seat);
    const status = { skills: mine.flatMap((e) => e.skills), blocked: [...new Set(mine.flatMap((e) => e.blocked))] };
    return status.skills.length || status.blocked.length ? status : null;
  }

  /**
   * 出局技能阶段，要不要问「是否发动技能」。只看大家都知道的事：板子上有没有出局能发动技能的角色，出局的人是不是都明摆着不能发动。
   * 所以问不问都不透露谁有技能。
   */
  exitAsked(s: GameState): boolean {
    // 从白天开始的板子，第一夜之前谁都没有技能
    if (s.phase.kind !== 'skills' || s.round === 0 || s.phase.entries.every((e) => e.known)) return false;
    // 因为死因得到技能的人，大家也都知道
    if (s.phase.entries.some((e) => s.players[e.seat - 1]!.causes.some((c) => this.content.causes[c]!.gives))) return true;
    const dealt = s.players.flatMap((p) => [...p.lost, ...p.cards]);
    return dealt.some((c) => this.content.roles[c.role].allSkills().some(isExitUsable));
  }

  /**
   * 顶替队伍（带刀）的人：队伍全部出局之后，返回队伍里每个人的座位；其他人和其他时候是 null。只能发给本人。
   * 夜里先有自己一步的人（例如石像鬼），每晚从自己那一步睁眼起才有；没有的人（例如被转化的平民），公布死讯后就有，好让他知道要睁眼。
   */
  armed(s: GameState, seat: Seat): { team: Seat[] } | null {
    const m = new Match(this.content, s);
    const p = m.at(seat);
    if (!p.alive || p.absent || m.context.knifeWaits(seat) || !m.skillsOf(seat).some(takesOver)) return null;
    const team = m.context.team();
    const { knifeAfter } = m.context.roleOf(seat);
    // 夜里刚出局、还没公布的，不能让本人提前知道
    if (!team.every((x) => m.at(x).out) || s.players.some((x) => x.seat !== seat && knifeAfter.includes(x.role) && !x.out)) return null;
    const wakes = s.steps.findIndex((id) => m.skillsAt(seat, id).length > 0);
    const early = !m.skillsAt(seat, s.steps[wakes]).some(takesOver);
    return early && !(s.phase.kind === 'night' && s.phase.step >= wakes) ? null : { team };
  }

  /**
   * 不和狼队见面的狼，从第二夜起每晚告诉他带刀了没有；其他人和其他时候是 null。只能发给本人。
   * 在狼人之前有自己一步的，从那一步睁眼起才有；没有的（狼鸦之爪、被转化的人），入夜就有。
   * 谍影重重里他们和狼队一起刀人，不用告诉。
   */
  knifeStatus(s: GameState, seat: Seat): boolean | null {
    if (s.phase.kind !== 'night' || s.round < 2 || s.rules.guessRoles) return null;
    const m = new Match(this.content, s);
    const p = m.at(seat);
    if (!p.alive || p.absent) return null;
    const { joins } = m.context.roleOf(seat);
    // 狼鸦之爪：入队以后和狼队一起刀人
    const joinsLater = Object.values(joins ?? {}).flat().some(isTeamUsable);
    const pack = s.steps.findIndex((id) => m.skillsAt(seat, id).some((k) => isTeamUsable(k)));
    if (pack >= 0) return joinsLater ? true : null;
    const alone = s.steps.findIndex((id) => m.skillsAt(seat, id).some(takesOver));
    if (alone < 0) return joinsLater ? false : null;
    const wakes = s.steps.findIndex((id) => m.skillsAt(seat, id).length > 0);
    if (wakes < alone && s.phase.step < wakes) return null;
    return this.armed(s, seat) !== null;
  }

  /** 本人今晚用过的技能和结果，给界面在目标头像上显示；天亮就没有了。只能发给本人。 */
  myActions(s: GameState, seat: Seat): Record<string, unknown>[] {
    if (s.phase.kind !== 'night') return [];
    return s.log.filter((e) => !e.public && e.night === s.round && e.by === seat)
      .map(({ type, target, targets, result, choice }) => ({ type, targets: targets ?? (target === undefined ? [] : [target]), result, choice }));
  }

  /** 本人被改到了哪个阵营，没有就是 null。天亮后、上警之前告诉本人，不要说是谁改的。 */
  turnedTo(s: GameState, seat: Seat): CampId | null {
    return s.players[seat - 1].turned?.camp ?? null;
  }

  sheriffVoters(s: GameState): Seat[] {
    return new Match(this.content, s).election.voters();
  }

  /** 每个人的得分和明细，游戏结束后才有 */
  score(s: GameState): SeatScore[] {
    return new ScoreKeeper(new Match(this.content, s)).scores();
  }
}
