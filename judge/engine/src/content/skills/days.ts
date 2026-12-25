import { DaySkill, StrikeSkill, type DayResult, type ExitUsable, type GameContext, type GameView, type Seat, type VerdictUsable, type Window } from '../../contract/index.ts';
import { isGood, isWolf } from '../camps.ts';
import { stays } from './passives.ts';

/** 狼人自爆 */
export class SelfDestruct extends DaySkill {
  readonly id: string = 'selfDestruct';
  override readonly action: string = 'selfDestruct';
  readonly windows: Window[] = ['election', 'speech', 'pk'];
  override readonly breaksDay = true;
  /** 被觉醒守卫守着时自爆不成：大家知道他是狼，但他留在场上。同一天不能再试。 */
  protected override ready(g: GameView, me: Seat): string | null {
    // 昨夜的结果还压着时，自刀的狼整个白天不能自爆
    if (g.s.withheld && g.s.night.attacks.some((x) => x.cause === 'knife' && x.target === me)) return 'knifedTonight';
    const { times, lastRound } = g.usage(me, this.id);
    return times > 0 && lastRound === g.s.round ? 'alreadyDone' : null;
  }
  protected fails(g: GameContext, me: Seat): boolean {
    if (!g.isProtected(me, 'selfDestruct')) return false;
    g.markKnown(me);
    g.log(true, 'boomFailed', { seat: me });
    return true;
  }
  useByDay(g: GameContext, me: Seat, _target?: Seat): DayResult {
    return this.fails(g, me) ? { stays: true } : { interrupt: 'selfDestruct' };
  }
}

/** 怪盗狼王的自爆：顶盾用过并且结束之后才可以 */
export class LaterSelfDestruct extends SelfDestruct {
  override readonly id = 'selfDestructLater';
  protected override ready(g: GameView, me: Seat) {
    const { times, lastRound } = g.usage(me, 'cloak');
    return times > 0 && lastRound < g.s.round ? super.ready(g, me) : 'cloakFirst';
  }
}

/** 血月使徒的自爆：当众翻牌，当晚好人的技能全部被封 */
export class BloodMoon extends SelfDestruct {
  override readonly id = 'bloodMoon';
  override useByDay(g: GameContext, me: Seat): DayResult {
    if (this.fails(g, me)) return { stays: true };
    g.reveal(me);
    for (const p of g.s.players) if (isGood(g, p.seat)) g.seal(p.seat, 1);
    return super.useByDay(g, me);
  }
}

/** 白狼王自爆时带走一人。不想带人就用普通的自爆。 */
export class BoomTake extends SelfDestruct {
  override readonly id = 'boomTake';
  override readonly action = 'boomTake';
  override readonly needsTarget = true;
  override useByDay(g: GameContext, me: Seat, target: Seat): DayResult {
    if (this.fails(g, me)) return { stays: true };
    return { interrupt: 'selfDestruct', log: 'selfDestruct', takes: { seat: target, cause: 'taken', log: 'take' } };
  }
  override worked(g: GameView, me: Seat) {
    return g.s.log.some((e) => e.type === 'take' && e.by === me);
  }
}

/** 觉醒白狼王的自爆：放逐发言时，诱导用过之后才可以；警上可以 */
export class SelfDestructAfterInduce extends SelfDestruct {
  override readonly id = 'selfDestructAfterInduce';
  protected override ready(g: GameView, me: Seat) {
    const late = g.s.phase.kind === 'speech' || g.s.phase.kind === 'exilePk';
    return late && g.usage(me, 'induce').times === 0 ? 'induceFirst' : super.ready(g, me);
  }
}

/** 觉醒白狼王诱导：对方自爆出局，可以带走一人。可以选自己。不公开他的身份。对方正被守着就不成功，次数照算。 */
export class Induce extends DaySkill {
  readonly id = 'induce';
  readonly windows: Window[] = ['speech', 'pk'];
  override readonly needsTarget = true;
  override readonly self = true;
  override readonly breaksDay = true;
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  useByDay(g: GameContext, me: Seat, target: Seat): DayResult {
    g.log(false, this.id, { by: me, target });
    if (g.isProtected(target, 'induced')) {
      g.log(true, 'induceFailed', { seat: target });
      g.strike(target, 'induced', me);
      return { stays: true };
    }
    return { interrupt: 'induced', seat: target, log: 'induced' };
  }
}

/** 被诱导的人带走一人 */
export class InducedTake extends StrikeSkill implements ExitUsable {
  readonly id = 'inducedTake';
  override readonly action = 'take';
  useOnExit(g: GameContext, me: Seat, target: Seat) {
    return g.strike(target, 'taken', me);
  }
}

/** 河豚：放逐投票的结果处理完以后翻牌，带走今天投过自己的人，平票时两轮都算。投票的人一个都不在了就不能用。 */
export class Sting extends DaySkill {
  readonly id = 'sting';
  readonly windows: Window[] = ['dusk'];
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  private voters(g: GameView, me: Seat): Seat[] {
    const votes = g.s.log.filter((e) => e.type === 'exileVote' && e.day === g.s.round && !e.undone).map((e) => e.votes as Record<Seat, Seat | null>);
    return g.s.players.map((p) => p.seat).filter((x) => x !== me && g.isAlive(x) && !stays(g, x) && votes.some((v) => v[x] === me));
  }
  protected override ready(g: GameView, me: Seat) {
    return this.voters(g, me).length ? null : 'nobodyVoted';
  }
  useByDay(g: GameContext, me: Seat): DayResult {
    const targets = this.voters(g, me);
    g.markKnown(me);
    g.log(true, this.id, { seat: me, targets: targets.filter((x) => !g.isProtected(x, 'stung')) });
    const out = g.strike(targets, 'stung', me);
    const followers = out.filter((x) => !targets.includes(x));
    if (followers.length) g.log(true, 'followed', { seats: followers });
    return { out, then: 'night' };
  }
}

/** 定序王子：当天第一次放逐投票的票数出来后翻牌，这次投票作废，他再发言一次，然后重投 */
export class Rewind extends DaySkill {
  readonly id = 'rewind';
  readonly windows: Window[] = ['revote'];
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  useByDay(g: GameContext, me: Seat): DayResult {
    g.markKnown(me);
    g.log(true, this.id, { seat: me });
    return { rewinds: true };
  }
}

/** 骑士决斗：对方是狼人阵营则对方出局并入夜，否则自己出局，继续发言 */
export class Duel extends DaySkill {
  readonly id = 'duel';
  override get settlesFirst() {
    return true;
  }
  readonly windows: Window[] = ['speech'];
  override readonly needsTarget = true;
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  useByDay(g: GameContext, me: Seat, target: Seat): DayResult {
    const hit = isWolf(g, target);
    g.log(true, 'duel', { by: me, target, hit });
    g.markKnown(me);
    g.markKnown(target);
    // 狼人被守住：没有人出局，大家继续发言
    const held = g.isProtected(target, 'duel');
    return { out: g.strike(hit ? target : me, 'duel', me), then: hit && !held ? 'night' : 'speech' };
  }
}

/** 侦探翻牌：拿到警徽，当天狼人不能自爆，发言结束后由他指定一人出局 */
export class Investigate extends DaySkill {
  readonly id = 'investigate';
  readonly windows: Window[] = ['speech'];
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  /** 先等警长选完发言顺序。翻牌拿到警徽后不再选，照原来的顺序 */
  protected override ready(g: GameView) {
    return g.s.speaking?.chosenBy != null ? 'directionFirst' : null;
  }
  useByDay(g: GameContext, me: Seat): DayResult {
    g.reveal(me);
    g.takeBadge(me);
    return { verdict: 'accuse' };
  }
}

/** 侦探指定的人当众翻牌，然后出局 */
export class Accuse extends StrikeSkill implements VerdictUsable {
  readonly id = 'accuse';
  useAsVerdict(g: GameContext, me: Seat, target: Seat) {
    g.reveal(target);
    return g.strike(target, 'accused', me);
  }
}

/** 开枪：猎人和狼王 */
export class Shoot extends StrikeSkill implements ExitUsable {
  readonly id = 'shoot';
  useOnExit(g: GameContext, me: Seat, target: Seat) {
    return g.strike(target, 'shot', me);
  }
}
