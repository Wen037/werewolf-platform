import {
  NightSkill, type CauseId, type DeathListener, type GameContext, type GameView, type NightEndListener, type Repeat, type Seat,
} from '../../contract/index.ts';
import { isWolf, WOLF } from '../camps.ts';

/** 标记：夜里只选人，之后某个时机才生效 */
export abstract class MarkSkill extends NightSkill {
  protected use() {}
}

/** 魅惑：自己出局时，当晚魅惑的人殉情，效力到下一次入夜；当晚没选就是空连，不带人。只有被骑士决斗出局不带人 */
export class Charm extends MarkSkill implements DeathListener {
  readonly id = 'charm';
  protected override repeat(): Repeat {
    return { rule: 'consecutive', code: 'sameTargetTwice' };
  }
  onDeath(g: GameContext, me: Seat, cause: CauseId) {
    const { hit: [lover], lastRound } = g.usage(me, this.id);
    return lover && lastRound === g.s.round && cause !== 'duel' ? [{ seat: lover, cause: 'lovesick' }] : [];
  }
  /** 真的带走了人才算发挥作用 */
  override worked(g: GameView, me: Seat) {
    return g.usage(me, this.id).hit.some((x) => g.at(x).causes.includes('lovesick'));
  }
}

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
    const pool = g.pickedTonight(this.id);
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
      g.grant(x, 'knife', { step: 'turned', now: true });
      g.log(false, 'converted', { by: me, target: x });
    }
  }
}
