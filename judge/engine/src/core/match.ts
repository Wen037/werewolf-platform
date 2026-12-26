import {
  isExitUsable, isTeamUsable, isSkillReplacer, type Cause, type CauseId, type Content, type ExitState, type GameState, type PhaseData, type Player, type Right, type Seat, type Skill, type SkillId, type StepId,
} from '../contract/index.ts';
import { SkillContext } from './context.ts';
import { DeathService } from './deaths.ts';
import { ElectionService } from './election.ts';
import { ExitService } from './exits.ts';
import { DayFlow } from './flow.ts';
import { NightResolver } from './night-resolver.ts';
import { WinJudge } from './judge.ts';
import type { MatchBase } from './ports.ts';
import { SpeakingService } from './speaking.ts';

/** 一局游戏：持有状态和内容，负责找技能、换阶段，其余的事分给各个服务。 */
export class Match implements MatchBase {
  readonly s: GameState;
  readonly content: Content;
  /** 交给技能的 GameContext */
  readonly context: SkillContext;
  readonly judge: WinJudge;
  readonly deaths: DeathService;
  readonly night: NightResolver;
  readonly election: ElectionService;
  readonly exits: ExitService;
  readonly flow: DayFlow;
  readonly speaking: SpeakingService;

  constructor(content: Content, s: GameState) {
    this.content = content;
    this.s = s;
    this.context = new SkillContext(this);
    this.judge = new WinJudge(this);
    this.deaths = new DeathService(this);
    this.night = new NightResolver(this);
    this.election = new ElectionService(this);
    this.exits = new ExitService(this);
    this.flow = new DayFlow(this);
    this.speaking = new SpeakingService(this);
  }

  go(phase: PhaseData) {
    this.s.phase = phase;
  }

  // ── 玩家 ──
  at(seat: Seat): Player {
    return this.s.players[seat - 1];
  }
  living(): Player[] {
    return this.s.players.filter((p) => p.alive);
  }
  /** 还没公布出局的人 */
  present(): Seat[] {
    return this.s.players.filter((p) => !p.out).map((p) => p.seat);
  }
  /** 白天的技能能选的人 */
  choosable(): Seat[] {
    return this.present().filter((x) => this.context.canChoose(x));
  }
  can(seat: Seat, right: Right): boolean {
    return !this.at(seat).revoked.includes(right);
  }

  canVote(seat: Seat): boolean {
    return this.can(seat, 'vote') && !this.at(seat).absent && !this.at(seat).muted.includes(this.s.round);
  }
  /** 现在这张牌的出局技能能不能发动。死因不许，或者夜里出局时技能正被封着，就不能。 */
  exitState(seat: Seat, atNight: boolean): ExitState {
    const given = this.at(seat).causes.flatMap((c) => this.cause(c).gives ?? []);
    if (given.length) return { skills: given, blocked: [] };
    const skills = this.skillsOf(seat).filter(isExitUsable).map((k) => k.id);
    if (!skills.length) return { skills, blocked: [] };
    const blocked = this.at(seat).causes.filter((c) => this.cause(c).noExitSkill);
    if (atNight && this.context.isSealed(seat)) blocked.unshift('sealed');
    return { skills: blocked.length ? [] : skills, blocked };
  }
  loseCard(seat: Seat) {
    const p = this.at(seat);
    const when = this.now();
    // 夜里掉牌的人，天亮后这一天照常发言，但不能投票
    if ('night' in when) p.muted.push(when.night);
    p.lost.push({ role: p.role, causes: p.causes, ...when, exit: this.exitState(seat, 'night' in when) });
    // 新的一张牌从头算：次数、被取消的资格、翻过的身份都不带过去
    for (const k of this.context.roleOf(seat).allSkills()) delete p.usage[k.id];
    p.cards.shift();
    Object.assign(p, { role: p.cards[0].role, causes: [], revoked: [], disguise: null, known: false });
  }

  // ── 技能 ──
  private grants(seat: Seat) {
    return this.at(seat).granted.filter((x) => x.from <= this.s.round && (x.to === null || this.s.round <= x.to));
  }
  /** 夜里的技能：现在这张牌的、还没轮到的牌提前能用的、组合多出来的 */
  private nights(seat: Seat): Record<StepId, Skill[]>[] {
    const { cards, combos } = this.at(seat);
    const { night, joins } = this.context.roleOf(seat);
    return [
      this.s.rules.guessRoles ? { ...night, ...joins } : night,
      ...cards.slice(1).map((c) => this.context.role(c.role).waitingNight),
      ...combos.map((id) => this.content.combos[id].night ?? {}),
    ];
  }
  /** 谍影重重：还没有睁对眼，不知道自己是谁，什么技能都没有 */
  unaware(seat: Seat): boolean {
    return !!this.s.rules.guessRoles && !this.at(seat).opened?.right;
  }
  /** 谍影重重：这个人在哪几步睁眼算猜对。狼队的人不用猜是哪一种狼，只在狼人那一步猜，猜对以后才轮到自己单独的那一步。 */
  guessSteps(seat: Seat): StepId[] {
    const { night, joins } = this.context.roleOf(seat);
    if (joins) return Object.keys(joins);
    const steps = Object.entries(night);
    const team = steps.filter(([, skills]) => skills.some(isTeamUsable));
    return (team.length ? team : steps).map(([step]) => step);
  }
  /** 谍影重重：这一步问不问大家要不要睁眼 */
  asksToOpen(step: StepId): boolean {
    return !!this.s.rules.guessRoles && this.s.players.some((p) => this.guessSteps(p.seat).includes(step));
  }
  /** 本人拥有的全部技能，不管有没有被停用 */
  owned(seat: Seat): Skill[] {
    if (this.unaware(seat)) return [];
    const role = this.context.roleOf(seat);
    return [...this.nights(seat).flatMap((x) => Object.values(x).flat()), ...role.skills, ...this.grants(seat).map((x) => this.skill(x.skill))];
  }
  /** 本人现在能用的技能 */
  skillsOf(seat: Seat): Skill[] {
    return this.active(seat, this.owned(seat));
  }
  /** 本人在夜里这一步能用的技能 */
  skillsAt(seat: Seat, id: StepId): Skill[] {
    if (this.unaware(seat)) return [];
    const turn = this.s.turns[id];
    if (turn && turn.seat !== seat) return [];
    const step = turn?.step ?? id;
    const gained = this.grants(seat).filter((x) => x.step === step).map((x) => this.skill(x.skill));
    return this.active(seat, [...new Set([...this.nights(seat).flatMap((x) => x[step] ?? []), ...gained])]);
  }
  /** 去掉被停用的 */
  private active(seat: Seat, skills: Skill[]): Skill[] {
    const kept = this.owned(seat).filter(isSkillReplacer).map((k) => k.keepsOnly(this.context, seat)).filter((x) => x !== null);
    return skills.filter((k) => kept.every((list) => list.includes(k.id)));
  }
  /** 在场的人里，实现了某个接口的技能 */
  listeners<T extends Skill>(is: (k: Skill) => k is T): { seat: Seat; skill: T }[] {
    return this.living().flatMap(({ seat }) => this.skillsOf(seat).filter(is).map((skill) => ({ seat, skill })));
  }
  /** 名字写错就立刻报错，不让规则悄悄失效 */
  skill(id: SkillId): Skill {
    const skill = this.content.skills[id];
    if (!skill) throw new Error(`用到了不存在的技能 ${id}`);
    return skill;
  }
  cause(id: CauseId): Cause {
    const cause = this.content.causes[id];
    if (!cause) throw new Error(`用到了不存在的死因 ${id}`);
    return cause;
  }

  // ── 记录 ──
  now(): { night: number } | { day: number } {
    const { phase, round } = this.s;
    return phase.kind === 'night' || phase.kind === 'arrange' ? { night: round } : { day: round };
  }
  log(isPublic: boolean, type: string, data: Record<string, unknown> = {}) {
    this.s.log.push({ ...this.now(), public: isPublic, type, ...data });
  }
}
