import { NightSkill, type CauseId, type GameContext, type GameView, type Quota, type Repeat, type Seat, type StepId, type Target } from '../../contract/index.ts';
import { isWolf } from '../camps.ts';
import { mistTonight, wolfBewitched } from './marks.ts';

/** 伤害：夜里记下，天亮前结算 */
export abstract class AttackSkill extends NightSkill {
  protected abstract readonly cause: CauseId;
  protected use(g: GameContext, me: Seat, [target]: Target[]) {
    g.attack(this.cause, target, me);
  }
}

/** 女巫的毒药；觉醒隐狼模仿女巫也得到它 */
export class Poison extends AttackSkill {
  readonly id: string = 'poison';
  override readonly action = 'poison';
  protected readonly cause = 'poison';
  override readonly self: true | string = true;
  override readonly family = 'poison';
  override readonly perGame = { times: 1, code: 'potionUsed' };
  override readonly oneOf?: { group: string; code: string } = { group: 'potion', code: 'onePotionPerNight' };
  protected override repeat(): Repeat {
    return { rule: 'tonight', code: 'sameTargetTwice' };
  }
  override info(g: GameView, me: Seat): Record<string, unknown> {
    return { poison: !this.spent(g, me) };
  }
}

/** 警犬咬人：守卫和解药都挡不住 */
export class Bite extends AttackSkill {
  readonly id = 'bite';
  protected readonly cause = 'bitten';
  override info() {
    return { bite: true };
  }
}

/** 猎魔人狩猎：对方是狼就对方出局，是好人就自己出局 */
export class Hunt extends AttackSkill {
  readonly id = 'hunt';
  protected readonly cause = 'hunted';
  override readonly nights = { from: 2 };
  protected override use(g: GameContext, me: Seat, [target]: Target[]) {
    g.attack(this.cause, isWolf(g, target.seat) ? target : me, me);
  }
}

/** 带刀：狼队全部出局后，改在狼人那一步睁眼刀人。同一晚不能刀同一人两次 */
export class KnifeSkill extends AttackSkill {
  readonly id: string = 'knife';
  protected readonly cause = 'knife';
  override readonly step: StepId | undefined = 'wolves';
  override readonly replacesTeam = true;
  override readonly self = true;
  protected override ready(g: GameView, me: Seat) {
    if (g.knifeWaits(me)) return 'noKnife';
    return wolfBewitched(g) ? 'sealed' : null;
  }
  protected override allow(g: GameView, _me: Seat, target: Seat) {
    if (mistTonight(g)?.includes(target) === false) return 'outsideMist';
    return g.attacked('knife').includes(target) ? 'sameTargetTwice' : null;
  }
  /** 有雾的晚上一定要刀 */
  override mustUse(g: GameView, _me: Seat) {
    return mistTonight(g) !== null;
  }
  override info(g: GameView, me: Seat): Record<string, unknown> {
    return { [this.id]: !this.ready(g, me) && !this.spent(g, me), ...(this.ready(g, me) === 'sealed' && { sealed: true }), ...(mistTonight(g) && { mist: mistTonight(g) }) };
  }
}

/** 额外狼刀：带刀以后才能用，得到几次就能用几次。觉醒隐狼和装甲狼模仿普通狼人得到一次，在自己那一步用，狼人那一步照常刀人；盗宝大师用蒙面人扛住放逐，每扛住一次得到一次。 */
export class ExtraKnife extends KnifeSkill {
  override readonly id = 'extraKnife';
  override readonly step = undefined;
  override readonly perGame: Quota = { times: 1, code: 'noKnife' };
  override spent(g: GameView, me: Seat) {
    return g.usage(me, this.id).times >= g.at(me).granted.filter((x) => x.skill === this.id).length;
  }
  override mustUse() {
    return false;
  }
}

/** 狼鸦之爪的觉醒爪击：入队后有一次，可以留着。只有觉醒守卫挡得住；守护、解药、梦游、未明之雾、子狐的迷惑都限制不了。 */
export class RavenClaw extends AttackSkill {
  readonly id = 'ravenClaw';
  protected readonly cause = 'clawed';
  override readonly perGame = { times: 1, code: 'alreadyDone' };
}
