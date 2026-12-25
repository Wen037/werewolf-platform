import { actionOf } from '../../contract/index.ts';
import type { Match } from '../match.ts';
import { phaseOf } from './index.ts';
import { Phase, type DataOf } from './phase.ts';

/** 昨夜的结果压到现在，马上要结算和公布。能救人的角色在这时出手。 */
export class RescuePhase extends Phase<'rescue'> {
  readonly kind = 'rescue';
  override readonly window = 'rescue';

  onTimeout(m: Match, { pending, from }: DataOf<'rescue'>) {
    m.night.settleLate();
    // 昨夜已经分出胜负，后面的事都不算
    if (!pending || !from || m.s.winner) return m.exits.announce('vote');
    // 回到他打断的那一刻，按昨夜已经结算的局面执行
    m.go(from);
    const phase = phaseOf(from);
    if (phase.usable(m, pending.seat).some((k) => actionOf(k) === pending.type)) phase.onSkill(m, from, pending);
  }
}
