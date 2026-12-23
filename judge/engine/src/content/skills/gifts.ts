import type { GameView, NightNotice, Seat } from '../../contract/index.ts';
import { Poison } from './attacks.ts';
import { CheckCamp } from './checks.ts';
import { GuardSkill } from './guards.ts';

// 奇迹商人送的技能：和原技能一样，只是一局一次，并且不占女巫当晚的一瓶药
const once = { times: 1, code: 'giftUsed' };

export class GiftCheck extends CheckCamp {
  override readonly id = 'giftCheck';
  override readonly perGame = once;
  override info(g: GameView, me: Seat): Record<string, unknown> {
    return { ...super.info(g, me), gift: this.spent(g, me) ? null : 'check' };
  }
}
export class GiftPoison extends Poison {
  override readonly id = 'giftPoison';
  override readonly perGame = once;
  override readonly oneOf = undefined;
  override info(g: GameView, me: Seat) {
    return { gift: this.spent(g, me) ? null : 'poison' };
  }
}
export class GiftGuard extends GuardSkill {
  override readonly perGame = once;
  constructor() {
    super('giftGuard', ['knife']);
  }
  override info(g: GameView, me: Seat) {
    return { gift: this.spent(g, me) ? null : 'guard' };
  }
}

const gifts: Record<string, string> = { giftCheck: 'check', giftPoison: 'poison', giftGuard: 'guard' };

/** 奇迹商人行动完，大家一起看手机：是幸运儿就看到收到了什么，其他人看到不是 */
export const notices = {
  luckyNotice: {
    info(g, me) {
      const mine = Object.keys(gifts).find((k) => g.has(me, k) && !g.skill(k).spent(g, me));
      return { lucky: mine ? gifts[mine] : null };
    },
  },
} satisfies Record<string, NightNotice>;
