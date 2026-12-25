import { NightSkill, PassiveSkill, type GameContext, type GameView, type Repeat, type Seat, type Target } from '../../contract/index.ts';
import { GOOD, WOLF } from '../camps.ts';

/** 查验：当场知道结果 */
export abstract class CheckSkill extends NightSkill {
  override readonly action: string = 'check';
  protected abstract result(g: GameView, target: Seat): unknown;
  protected use(g: GameContext, _me: Seat, [target]: Target[]) {
    return { result: this.result(g, target.seat) };
  }
  /** 本人以前查过谁、结果是什么 */
  override info(g: GameView, me: Seat): Record<string, unknown> {
    const mine = g.s.log.filter((e) => e.type === 'check' && e.by === me);
    return { checked: mine.map((e) => ({ seat: e.target, result: e.result, night: e.night })) };
  }
}

/** 查好坏。每晚都可以重复查同一人，但同一晚查两次时不能是同一人。 */
export class CheckCamp extends CheckSkill {
  readonly id: string = 'checkCamp';
  override readonly family = 'checkCamp';
  protected override repeat(): Repeat {
    return { rule: 'tonight', code: 'sameTargetTwice' };
  }
  protected override allow(g: GameView, _me: Seat, target: Seat) {
    // 场上有人看到的不是自己的真身份（例如灯影预言家）时，不能查身份已经公开的人，否则一查就露馅
    const someoneFooled = g.s.players.some((p) => g.roleOf(p.seat).selfRole);
    return someoneFooled && g.at(target).known ? 'alreadyKnown' : null;
  }
  protected result(g: GameView, target: Seat): string {
    // 谍影重重：看到具体身份
    if (g.s.rules.guessRoles) return g.seenRole(target);
    return g.seenCamp(target);
  }
}

/** 灯影预言家：结果和真实相反 */
export class FalseCheckCamp extends CheckCamp {
  override readonly id = 'falseCheckCamp';
  protected override result(g: GameView, target: Seat) {
    return g.seenCamp(target) === WOLF ? GOOD : WOLF;
  }
}

/** 查具体身份，不能重复查同一人 */
export class CheckRole extends CheckSkill {
  readonly id = 'checkRole';
  protected override repeat(): Repeat {
    return { rule: 'ever', code: 'alreadyChecked' };
  }
  protected result(g: GameView, target: Seat) {
    return g.seenRole(target);
  }
}

/** 假面：查一个人今晚在不在舞池 */
export class Peek extends CheckSkill {
  readonly id = 'peek';
  override readonly action = 'peek';
  override readonly self = true;
  override readonly nights = { from: 2 };
  protected result(g: GameView, target: Seat) {
    return g.pickedTonight('dance').includes(target);
  }
  override info() {
    return {};
  }
}

/** 守墓：得知上一个白天被放逐的人是好人还是狼人 */
export class SeeExiled extends PassiveSkill {
  readonly id = 'seeExiled';
  override info(g: GameView): Record<string, unknown> {
    const { exiledToday } = g.s;
    return { exiled: exiledToday, side: exiledToday === null ? null : g.seenCamp(exiledToday) };
  }
}
