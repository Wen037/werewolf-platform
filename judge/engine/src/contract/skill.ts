import { need } from './errors.ts';
import type { GameContext, GameView, Target } from './game.ts';
import type { DayResult, DayUsable, NightUsable, TeamUsable } from './hooks.ts';
import type { BoardConfig, CauseId, Seat, SkillId, StepId, Window } from './types.ts';

/** 使用次数的限制。code 是拒绝时的代号。 */
export interface Quota {
  times: number;
  code: string;
}
/** 重复选人的限制：同一晚、连续两晚、整局 */
export interface Repeat {
  rule: 'tonight' | 'consecutive' | 'ever';
  code: string;
}
type Info = Record<string, unknown>;

/** 技能的根类。技能对象不存对局数据，所有对局共用一个；用过几次、选过谁都在 GameState 里。 */
export abstract class Skill {
  abstract readonly id: SkillId;
  /** 玩家操作的名字，不写就是 id。几个技能可以共用，例如查好坏和查身份都是 check。 */
  readonly action?: string;

  /** 有这个技能的人不会因这些死因出局 */
  readonly immune: readonly CauseId[] = [];

  /** 轮到自己时，本人能看到什么 */
  info(_g: GameView, _me: Seat): Info {
    return {};
  }
  /** 次数已经用完，以后都用不了 */
  spent(_g: GameView, _me: Seat): boolean {
    return false;
  }
  /** 计分用：这个技能算不算发挥了作用 */
  worked(g: GameView, me: Seat): boolean {
    return g.usage(me, this.id).times > 0;
  }
}

export const actionOf = (k: Skill): string => k.action ?? k.id;

const usedUp = (g: GameView, me: Seat, k: Skill, quota?: Quota) => !!quota && g.usage(me, k.id).times >= quota.times;

/** 夜里主动用的技能。检查的步骤固定在这里，子类只写自己的限制和效果。 */
export abstract class NightSkill extends Skill implements NightUsable {
  /** 一局最多几次 */
  readonly perGame?: Quota;
  /** 同一组技能一晚只能用一个，例如女巫的两瓶药 */
  readonly oneOf?: { group: string; code: string };
  /** 能不能选自己；不能就写拒绝的代号 */
  readonly self: true | string = 'notSelf';
  /** 只在这几夜能用 */
  readonly nights: { from?: number; to?: number } = {};
  /** 一次选几个人；0 是不用选人 */
  readonly pick: number = 1;
  /** 必须使用：时间到还没选就随机；能选的人不够就不能用。违规离场的人：必须的随机，其余都不发动 */
  readonly required: boolean = false;
  /** 不受 GameContext.mirror 影响，照样落在选的人身上 */
  readonly direct: boolean = false;
  /** 要另外选的东西 */
  readonly choices?: readonly string[];
  /** 固定在哪一步用；不写就在角色声明的那一步，或得到它的那一步 */
  readonly step?: StepId;
  /** 顶替队伍的技能：队伍（TeamSkill 的人）全部出局后才能用，之前本人在那一步不睁眼 */
  readonly replacesTeam: boolean = false;
  /** 同一族的技能合起来算重复选人，例如自带的守护和收到的守护 */
  readonly family?: string;

  /** 重复选人的限制，可以由板子的规则决定 */
  protected repeat(_g: GameView): Repeat | null {
    return null;
  }
  /** 子类自己的使用条件 */
  protected ready(_g: GameView, _me: Seat): string | null {
    return null;
  }
  /** 子类自己的选人条件 */
  protected allow(_g: GameView, _me: Seat, _target: Seat): string | null {
    return null;
  }
  /** 效果。返回值写进私密记录，例如查验结果。 */
  protected abstract use(g: GameContext, me: Seat, targets: Target[], choice?: string): Info | void;

  override spent(g: GameView, me: Seat): boolean {
    return usedUp(g, me, this, this.perGame);
  }
  mustUse(_g: GameView, _me: Seat): boolean {
    return this.required;
  }
  choicesFor(_g: GameView, _me: Seat): readonly string[] {
    return this.choices ?? [];
  }

  refusal(g: GameView, me: Seat): string | null {
    if (g.isSealed(me)) return 'sealed';
    const code = this.ready(g, me);
    if (code) return code;
    const { from = 1, to = Infinity } = this.nights;
    // 谍影重重：不一定第一夜就猜对，所以只有第一夜能用的，改成猜对那一夜起能用
    if (g.s.round < from || (g.s.round > to && !g.s.rules.guessRoles)) return 'notThisNight';
    if (this.spent(g, me)) return this.perGame!.code;
    if (this.oneOf && g.s.night.groups.includes(`${me}:${this.oneOf.group}`)) return this.oneOf.code;
    return null;
  }

  refusesTarget(g: GameView, me: Seat, target: Seat): string | null {
    if (!g.canChoose(target)) return 'badTarget';
    if (this.self !== true && target === me) return this.self;
    const refused = g.roleOf(target).untargetable[this.id];
    if (refused) return refused;
    const repeat = this.repeat(g);
    if (repeat && this.recent(g, me, repeat.rule).includes(target)) return repeat.code;
    return this.allow(g, me, target);
  }

  /** 按重复规则，最近选过的号码 */
  private recent(g: GameView, me: Seat, rule: Repeat['rule']): Seat[] {
    const family = Object.keys(g.at(me).usage).filter((id) => {
      const k = g.skill(id);
      return id === this.id || (this.family && k instanceof NightSkill && k.family === this.family);
    });
    return family.map((id) => g.usage(me, id)).flatMap((u) => {
      if (rule === 'ever') return u.targets;
      return u.lastRound >= g.s.round - (rule === 'tonight' ? 0 : 1) ? u.last : [];
    });
  }

  perform(g: GameContext, me: Seat, targets: Seat[], choice?: string) {
    const picked = this.pick > 0 ? targets : [];
    if (this.pick > 0) {
      need(targets.length === this.pick && new Set(targets).size === this.pick, 'badTarget');
      need(targets.every((x) => g.at(x)?.alive), 'badTarget');
    }
    const no = this.refusal(g, me) ?? picked.map((x) => this.refusesTarget(g, me, x)).find((code) => code);
    if (no) need(false, no);
    const choices = this.choicesFor(g, me);
    if (choices.length) need(choice !== undefined && choices.includes(choice), 'badChoice');

    const aims = picked.map((x) => g.aim(x, this.direct ? undefined : me));
    const extra = this.use(g, me, aims, choice) ?? {};
    g.record(me, this.id, aims);
    if (this.oneOf) g.s.night.groups.push(`${me}:${this.oneOf.group}`);
    g.log(false, actionOf(this), { by: me, ...(this.pick === 1 ? { target: picked[0] } : { targets: picked }), ...extra });
  }
}

/** 几个人一起决定的技能 */
export abstract class TeamSkill extends Skill implements TeamUsable {
  /** 队里有一个人被封，整队都不能用 */
  teamRefusal(g: GameView, members: Seat[]): string | null {
    return members.some((x) => g.isSealed(x)) ? 'sealed' : null;
  }
  refusesTarget(g: GameView, target: Seat): string | null {
    if (!g.canChoose(target)) return 'badTarget';
    // 谍影重重：没猜对的狼美人照样能刀，不然狼队一选就知道他是谁
    if (g.s.rules.guessRoles && !g.at(target).opened?.right) return null;
    return g.roleOf(target).untargetable[this.id] ?? null;
  }
  abstract settle(g: GameContext, votes: Record<Seat, Seat | null>): void;
}

/** 白天主动用的技能 */
export abstract class DaySkill extends Skill implements DayUsable {
  abstract readonly windows: Window[];
  readonly needsTarget: boolean = false;
  readonly self: boolean = false;
  readonly breaksDay: boolean = false;
  get settlesFirst(): boolean {
    return this.breaksDay;
  }
  readonly perGame?: Quota;

  protected ready(_g: GameView, _me: Seat): string | null {
    return null;
  }
  override spent(g: GameView, me: Seat): boolean {
    return usedUp(g, me, this, this.perGame);
  }
  refusesTarget(_g: GameView, _me: Seat, _target: Seat): string | null {
    return null;
  }
  dayRefusal(g: GameView, me: Seat): string | null {
    return this.spent(g, me) ? this.perGame!.code : this.ready(g, me);
  }
  abstract useByDay(g: GameContext, me: Seat, target: Seat): DayResult;
}

/** 指定一个人的技能：子类再实现 ExitUsable（出局后用）或 VerdictUsable（代替放逐） */
export abstract class StrikeSkill extends Skill {}

/** 不用玩家出手的技能：子类实现要监听的接口，或者只提供 info */
export abstract class PassiveSkill extends Skill {
  /** 这个板子要不要为它叫醒本人。一步里的技能全都不用叫醒，夜里就没有这一步。 */
  wakesOn(_board: BoardConfig): boolean {
    return true;
  }
}
