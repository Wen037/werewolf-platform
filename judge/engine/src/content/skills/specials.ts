import { isNightUsable, NightSkill, type ExileListener, type GameContext, type GameView, type Repeat, type Seat, type Target } from '../../contract/index.ts';
import { isWolf } from '../camps.ts';

/** 模仿：立即显示成对方的身份，并得到那个角色声明的 mimicGives。对方自己也模仿过别人，就照他模仿来的身份学；还没模仿过的觉醒隐狼和装甲狼当作小狼。 */
export class Mimic extends NightSkill {
  readonly id = 'mimic';
  override readonly perGame = { times: 1, code: 'mimicUsed' };
  protected use(g: GameContext, me: Seat, [target]: Target[]) {
    const seen = g.seenRole(target.seat);
    const role = g.role(seen).copiedAs ?? seen;
    g.disguise(me, role);
    const { mimicGives, night } = g.role(role);
    // 睁眼才看得到的，例如守墓，也要在夜里叫他；他总在自己这一步睁眼，不和对方见面
    const awake = Object.values(night).flat();
    for (const k of mimicGives) g.grant(me, k.id, isNightUsable(k) || !awake.includes(k) ? {} : { step: Object.keys(g.roleOf(me).night)[0]! });
    return { result: role };
  }
  override info(g: GameView, me: Seat) {
    return { canMimic: !this.spent(g, me) };
  }
}

/** 首夜选一人崇拜，胜负跟随他；不选就随机。对方不知情。 */
export class Worship extends NightSkill {
  readonly id = 'worship';
  /** 只改自己的胜负，不算对他用技能，狼妃弹不回 */
  override readonly direct = true;
  override readonly nights = { to: 1 };
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  override readonly required = true;
  protected use(g: GameContext, me: Seat, [target]: Target[]) {
    g.follow(me, target.seat);
  }
  override info(g: GameView, me: Seat) {
    return { idol: g.usage(me, this.id).last[0] ?? null };
  }
}

/** 怪盗狼王顶盾：只要活着，哪一晚都可以选，一局一次；从当晚到第二天放逐结束都不会出局；被放逐或被指定时翻牌但留在场上 */
export class Cloak extends NightSkill implements ExileListener {
  readonly id = 'cloak';
  override readonly pick = 0;
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  protected use(g: GameContext, me: Seat) {
    g.protect(me, undefined, me);
  }
  override info(g: GameView, me: Seat) {
    return { canCloak: !this.spent(g, me) };
  }
  onExile(g: GameContext, me: Seat) {
    if (!this.spent(g, me) || g.usage(me, this.id).lastRound !== g.s.round) return false;
    g.reveal(me);
    g.log(true, 'noExile');
    return true;
  }
}

/** 魔术师：最先行动，互换两个人的号码，当晚有效。每人一局只能被换一次，可以换自己。 */
export class Swap extends NightSkill {
  readonly id = 'swap';
  override readonly pick = 2;
  override readonly self = true;
  protected override repeat(): Repeat {
    return { rule: 'ever', code: 'alreadySwapped' };
  }
  protected use(g: GameContext, _me: Seat, [a, b]: Target[]) {
    g.swap(a.seat, b.seat);
  }
  override info(g: GameView, me: Seat) {
    return { swapped: g.usage(me, this.id).targets };
  }
}

/** 梦魇恐惧：最先行动，对方当晚不能用技能。首夜还不认识队友；之后不能恐惧队友。模仿来的人不认识狼队，谁都能选。 */
export class Fear extends NightSkill {
  readonly id = 'fear';
  protected override repeat(): Repeat {
    return { rule: 'consecutive', code: 'sameTargetTwice' };
  }
  protected override allow(g: GameView, me: Seat, target: Seat) {
    return g.s.round > 1 && g.inTeam(me) && g.inTeam(target) ? 'notTeammate' : null;
  }
  protected use(g: GameContext, _me: Seat, [target]: Target[]) {
    g.seal(target.seat);
  }
}

/** 送礼的种类，对应收到的技能 */
const GIFTS: Record<string, string> = { check: 'giftCheck', poison: 'giftPoison', guard: 'giftGuard' };

/** 奇迹商人：第一夜必须送，不送就随机。送一名其他人一次查验、毒或守护。送给狼，对方得不到，自己天亮出局。 */
export class Gift extends NightSkill {
  readonly id = 'gift';
  override readonly required = true;
  override readonly nights = { to: 1 };
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  override readonly choices = Object.keys(GIFTS);
  protected use(g: GameContext, me: Seat, [target]: Target[], choice?: string) {
    if (isWolf(g, target.seat)) g.attack('traded', me, me);
    // 收到的人在当晚所有人行动完之后使用，也可以留到以后
    else g.grant(target.seat, GIFTS[choice!], { step: 'lucky', now: true });
    return { choice };
  }
  override info(g: GameView, me: Seat) {
    return { canGift: !this.refusal(g, me) };
  }
}
