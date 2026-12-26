import type { Seat } from '../contract/index.ts';
import type { Judge, MatchBase } from './ports.ts';

type Needs = Pick<MatchBase, 's' | 'content' | 'context'>;

/** 胜负：先达成条件的先赢，之后不再改变 */
export class WinJudge implements Judge {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }
  check() {
    const { s, content, context } = this.m;
    s.winner ??= s.wins.map((id) => content.wins[id]).find((w) => w.reached(context))?.camp ?? null;
  }
  /** 一夜结算完，没有人出局也要判定的条件 */
  nightOver() {
    const { s, content, context } = this.m;
    s.winner ??= s.wins.map((id) => content.wins[id]).find((w) => w.atNightEnd && w.reached(context))?.camp ?? null;
  }
  /** 随获胜阵营一起赢的人 */
  winners(): Seat[] {
    return this.m.s.players.map((p) => p.seat).filter((x) => this.m.context.sideOf(x) === this.m.s.winner);
  }
}
