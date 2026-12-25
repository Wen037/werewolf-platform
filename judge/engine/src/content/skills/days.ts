import { DaySkill, StrikeSkill, type DayResult, type ExitUsable, type GameContext, type GameView, type Seat, type VerdictUsable, type Window } from '../../contract/index.ts';
import { isGood, isWolf } from '../camps.ts';

/** 狼人自爆 */
export class SelfDestruct extends DaySkill {
  readonly id: string = 'selfDestruct';
  override readonly action = 'selfDestruct';
  readonly windows: Window[] = ['election', 'speech', 'pk'];
  useByDay(_g: GameContext, _me: Seat): DayResult {
    return { interrupt: 'selfDestruct' };
  }
}

/** 怪盗狼王的自爆：顶盾用过并且结束之后才可以 */
export class LaterSelfDestruct extends SelfDestruct {
  override readonly id = 'selfDestructLater';
  protected override ready(g: GameView, me: Seat) {
    const { times, lastRound } = g.usage(me, 'cloak');
    return times > 0 && lastRound < g.s.round ? null : 'cloakFirst';
  }
}

/** 血月使徒的自爆：当众翻牌，当晚好人的技能全部被封 */
export class BloodMoon extends SelfDestruct {
  override readonly id = 'bloodMoon';
  override useByDay(g: GameContext, me: Seat): DayResult {
    g.reveal(me);
    for (const p of g.s.players) if (isGood(g, p.seat)) g.seal(p.seat, 1);
    return super.useByDay(g, me);
  }
}

/** 骑士决斗：对方是狼人阵营则对方出局并入夜，否则自己出局，继续发言 */
export class Duel extends DaySkill {
  readonly id = 'duel';
  readonly windows: Window[] = ['speech'];
  override readonly needsTarget = true;
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  useByDay(g: GameContext, me: Seat, target: Seat): DayResult {
    const hit = isWolf(g, target);
    g.log(true, 'duel', { by: me, target, hit });
    g.markKnown(me);
    g.markKnown(target);
    return { out: g.strike(hit ? target : me, 'duel', me), then: hit ? 'night' : 'speech' };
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
