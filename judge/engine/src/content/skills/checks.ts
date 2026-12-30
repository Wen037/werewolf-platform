import { NightSkill, PassiveSkill, type CauseId, type GameContext, type GameView, type Repeat, type Seat, type Target } from '../../contract/index.ts';
import { GOOD, isWolf, WOLF } from '../camps.ts';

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
  protected result(g: GameView, target: Seat) {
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
  readonly id: string = 'checkRole';
  protected override repeat(): Repeat {
    return { rule: 'ever', code: 'alreadyChecked' };
  }
  protected result(g: GameView, target: Seat) {
    return g.seenRole(target);
  }
}

/** 通灵师：查具体身份，可以重复查同一人，因为盗宝大师的身份每晚都换 */
export class SeeRole extends CheckRole {
  override readonly id: string = 'seeRole';
  protected override repeat(): Repeat {
    return { rule: 'tonight', code: 'alreadyChecked' };
  }
}

/** 查具体身份，每晚都能查，也可以重复查。从第二夜起，查到某种人会让对方出局，守护和解药都救不了。 */
abstract class DeadlyCheck extends CheckSkill {
  protected abstract readonly cause: CauseId;
  /** 查到这个人会不会让他出局 */
  protected abstract kills(g: GameView, target: Seat): boolean;
  protected result(g: GameView, target: Seat) {
    return g.seenRole(target);
  }
  protected override use(g: GameContext, me: Seat, targets: Target[]) {
    if (g.s.round >= 2 && this.kills(g, targets[0].seat)) g.attack(this.cause, targets[0], me);
    return super.use(g, me, targets);
  }
}

/** 纯白之女：查到狼就让他出局。模仿成好人的狼查不出来，所以没事。 */
export class Purge extends DeadlyCheck {
  readonly id = 'purge';
  protected readonly cause = 'exposed';
  protected kills(g: GameView, target: Seat) {
    return g.role(g.seenRole(target)).camp === WOLF;
  }
}

/** 狼巫：只能查狼队以外的人，查到纯白之女就让对方出局。模仿来的人不认识狼队，谁都能查。 */
export class Hex extends DeadlyCheck {
  readonly id = 'hex';
  protected readonly cause = 'hexed';
  protected override allow(g: GameView, me: Seat, target: Seat) {
    return g.inTeam(me) && g.inTeam(target) ? 'notTeammate' : null;
  }
  protected kills(g: GameView, target: Seat) {
    return g.seenRole(target) === 'pureLady' && !isWolf(g, target);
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
