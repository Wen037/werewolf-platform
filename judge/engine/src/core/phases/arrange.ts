import { need } from '../../contract/index.ts';
import { lastCardsLast } from '../deal.ts';
import type { Match } from '../match.ts';
import { Phase, type DataOf, type PlayerFlow } from './phase.ts';

/** 首夜之前：各自排好手牌的使用顺序，时间到之前可以改；没排就按发牌的顺序 */
export class ArrangePhase extends Phase<'arrange'> {
  readonly kind = 'arrange';
  override onFlow(m: Match, _ph: DataOf<'arrange'>, a: PlayerFlow) {
    need(a.type === 'arrange', 'notNow');
    const p = m.at(a.seat);
    const valid = Array.isArray(a.order) && a.order.length === p.cards.length && p.cards.every((_, i) => a.order.includes(i));
    need(valid, 'badOrder');
    p.cards = lastCardsLast(m.content, a.order.map((i) => p.cards[i]));
    p.role = p.cards[0].role;
  }
  onTimeout(m: Match) {
    m.log(false, 'hands', { hands: m.s.players.map(({ seat, cards, combos }) => ({ seat, cards: structuredClone(cards), combos })) });
    m.go({ kind: 'night', step: 0 });
  }
}
