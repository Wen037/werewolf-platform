import type { ScoreItem, Seat } from '../contract/index.ts';
import type { MatchBase } from './ports.ts';

export interface SeatScore {
  seat: Seat;
  total: number;
  items: (ScoreItem & { points: number })[];
}

type Needs = Pick<MatchBase, 's' | 'content' | 'context'>;

/** 计分：游戏结束后逐条跑计分规则，算出每个人的总分和明细 */
export class ScoreKeeper {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }
  scores(): SeatScore[] {
    const { s, content, context } = this.m;
    if (s.phase.kind !== 'ended') return [];
    const items = content.scoring.flatMap((rule) => rule.items(context)).map((x) => ({ ...x, points: s.points[x.key] }));
    return s.players.map(({ seat }) => {
      const mine = items.filter((x) => x.seat === seat);
      return { seat, total: mine.reduce((sum, x) => sum + x.points, 0), items: mine };
    });
  }
}
