import {
  NightSkill, type CauseId, type DeathListener, type GameContext, type GameView, type NightEndListener, type Repeat, type Seat, type Target, type VoteAdder,
} from '../../contract/index.ts';
import { GOOD, isWolf, WOLF } from '../camps.ts';

/** 标记：夜里只选人，之后某个时机才生效 */
export abstract class MarkSkill extends NightSkill {
  protected use(_g: GameContext, _me: Seat, _targets: Target[]) {}
}

/** 魅惑：自己出局时，当晚魅惑的人殉情，效力到下一次入夜；当晚没选就是空连，不带人。只有被骑士决斗出局不带人 */
export class Charm extends MarkSkill implements DeathListener {
  readonly id = 'charm';
  protected override repeat(): Repeat {
    return { rule: 'consecutive', code: 'sameTargetTwice' };
  }
  protected override ready(g: GameView, me: Seat) {
    return g.pickedTonight('bewitch').includes(me) ? 'sealed' : null;
  }
  /** 被子狐迷惑，和被恐惧看到的一样 */
  override info(g: GameView, me: Seat): Record<string, unknown> {
    return this.ready(g, me) ? { sealed: true } : {};
  }
  onDeath(g: GameContext, me: Seat, cause: CauseId) {
    const { hit: [lover], lastRound } = g.usage(me, this.id);
    // 河豚被刀后翻牌，当天带不走人
    const stopped = g.s.phase.kind !== 'night' && g.s.log.some((e) => e.type === 'venom' && e.day === g.s.round);
    return lover && lastRound === g.s.round && cause !== 'duel' && !stopped ? [{ seat: lover, cause: 'lovesick' }] : [];
  }
  /** 真的带走了人才算发挥作用 */
  override worked(g: GameView, me: Seat) {
    return g.usage(me, this.id).hit.some((x) => g.at(x).causes.includes('lovesick'));
  }
}

/** 乌鸦诅咒：第二天放逐投票时对方多一票，自己出局了也算 */
export class Curse extends MarkSkill implements VoteAdder {
  readonly id = 'curse';
  override readonly self = true;
  protected override repeat(): Repeat {
    return { rule: 'consecutive', code: 'sameTargetTwice' };
  }
  extraVotes(g: GameView, me: Seat) {
    const { hit, lastRound } = g.usage(me, this.id);
    return lastRound === g.s.round ? hit : [];
  }
}

/** 子狐迷惑：对方是狼，所有狼当晚都不能刀；是狼美人，她当晚也不能魅惑 */
export class Bewitch extends MarkSkill {
  readonly id = 'bewitch';
  override readonly nights = { from: 2 };
  override readonly perGame = { times: 1, code: 'alreadyDone' };
}
/** 今晚有狼被迷惑 */
export const wolfBewitched = (g: GameView) => g.pickedTonight('bewitch').some((x) => isWolf(g, x));

/** 蚀时狼妃封锁：最先行动，当晚好人对他用的技能都落回自己身上，解药除外。可以选自己。真的弹回过一次，从下一晚起就没有这个技能了。 */
export class Eclipse extends MarkSkill {
  readonly id = 'eclipse';
  override readonly self = true;
  protected override repeat(): Repeat {
    return { rule: 'consecutive', code: 'sameTargetTwice' };
  }
  protected override use(g: GameContext, me: Seat, [target]: Target[]) {
    g.mirror(target, GOOD, me);
  }
  override spent(g: GameView, me: Seat) {
    return g.s.log.some((e) => e.type === 'mirrored' && e.by === me);
  }
  protected override ready(g: GameView, me: Seat) {
    return this.spent(g, me) ? 'alreadyDone' : null;
  }
  override info(g: GameView, me: Seat): Record<string, unknown> {
    return this.spent(g, me) ? { worked: true } : {};
  }
  override worked(g: GameView, me: Seat) {
    return this.spent(g, me);
  }
}

/** 炼金魔女的未明之雾：圈定三人，狼队当晚只能刀其中一人，不刀就随机。狼鸦之爪不受影响。 */
export class Mist extends MarkSkill {
  readonly id = 'mist';
  override readonly pick = 3;
  override readonly self = true;
  override readonly direct = true;
  override readonly perGame = { times: 1, code: 'alreadyDone' };
}
/** 今晚圈定的号码；没有就是 null */
export const mistTonight = (g: GameView): Seat[] | null =>
  g.s.players.map((p) => g.usage(p.seat, 'mist')).find((u) => u.times > 0 && u.lastRound === g.s.round)?.last ?? null;

/** 起舞：每晚选三人进舞池，每人一局只能进一次。天亮前结算，人少的一方出局。 */
export class Dance extends MarkSkill implements NightEndListener {
  readonly id = 'dance';
  override readonly pick = 3;
  override readonly self = true;
  override readonly required = true;
  override readonly nights = { from: 2 };
  protected override repeat(): Repeat {
    return { rule: 'ever', code: 'alreadyDanced' };
  }
  override info(g: GameView, me: Seat) {
    return { danced: g.usage(me, this.id).targets };
  }
  onNightEnd(g: GameContext, me: Seat) {
    // 选的人被封锁时，换成舞者自己，可能和他选的重复
    const { hit, lastRound } = g.usage(me, this.id);
    const pool = lastRound === g.s.round ? [...new Set(hit)] : [];
    const masked = g.pickedTonight('mask');
    // 舞者自己也在舞池，三个人当晚都不怕狼刀
    if (pool.includes(me)) for (const x of pool) g.protect(x, ['knife'], me);
    const wolves = pool.filter((x) => isWolf(g, x) !== masked.includes(x));
    const others = pool.filter((x) => !wolves.includes(x));
    for (const x of wolves.length < others.length ? wolves : others) g.attack('danced', x, me);
  }
}

/** 面具：戴上的人今晚在舞池里算相反的阵营 */
export class Mask extends MarkSkill {
  readonly id = 'mask';
  override readonly self = true;
  override readonly nights = { from: 2 };
  protected override repeat(): Repeat {
    return { rule: 'consecutive', code: 'sameTargetTwice' };
  }
}

/** 觉醒石像鬼：首夜必须转化一名狼的邻座。所有人行动完才生效，对方当晚照原身份行动，天亮后才知道 */
export class Convert extends MarkSkill implements NightEndListener {
  readonly id = 'convert';
  override readonly required = true;
  override readonly nights = { to: 1 };
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  protected override allow(g: GameView, _me: Seat, target: Seat) {
    if (isWolf(g, target)) return 'notWolf';
    const n = g.s.players.length;
    return [target === 1 ? n : target - 1, target === n ? 1 : target + 1].some((x) => isWolf(g, x)) ? null : 'notNextToWolf';
  }
  override info(g: GameView, me: Seat) {
    const options = g.s.round === 1 ? g.s.players.map((p) => p.seat).filter((x) => !this.refusesTarget(g, me, x)) : [];
    return { canConvert: options, converted: g.usage(me, this.id).hit };
  }
  onNightEnd(g: GameContext, me: Seat) {
    for (const x of g.s.round === 1 ? g.pickedTonight(this.id) : []) {
      if (isWolf(g, x)) continue;
      g.convert(x, WOLF, WOLF);
      g.grant(x, 'turned');
      g.grant(x, 'knife', { now: true });
      g.log(false, 'converted', { by: me, target: x });
    }
  }
}
