import { need, type BoardConfig, type Card, type Content, type GameState, type RoleId } from '../contract/index.ts';
import { nextRandom } from './random.ts';

/** 固定放最后的牌排到最后，其余顺序不变 */
export const lastCardsLast = (content: Content, cards: Card[]): Card[] =>
  [false, true].flatMap((last) => cards.filter((c) => content.roles[c.role].alwaysLast === last));

export const combosOf = (content: Content, cards: Card[]) =>
  cards.length < 2 ? [] : Object.keys(content.combos).filter((id) => content.combos[id].fits(cards.map((c) => content.roles[c.role])));

/** 发牌：洗牌，每人几张，复刻牌变成同一人的另一张；没凑出板子要的组合就重发。fixed 是测试指定的牌，不洗也不重发。 */
export function deal(content: Content, s: Pick<GameState, 'seed'>, b: BoardConfig, fixed?: RoleId[]): Card[][] {
  const each = b.cardsEach ?? 1;
  for (let i = 0; i < 1000; i++) {
    const deck = fixed ?? shuffle(s, b.roles);
    const hands = Array.from({ length: deck.length / each }, (_, x) => handOf(content, deck.slice(x * each, (x + 1) * each)));
    const found = hands.flatMap((cards) => combosOf(content, cards));
    if (fixed || (b.mustDeal ?? []).every((id) => found.includes(id))) return hands;
  }
  need(false, 'badBoard'); // 牌里凑不出要的组合
  return [];
}

function handOf(content: Content, roles: RoleId[]): Card[] {
  const copies = (r: RoleId) => content.roles[r].copiesCard;
  const original = roles.find((r) => !copies(r));
  return lastCardsLast(content, roles.map((r) => (copies(r) && original ? { role: original, copied: true } : { role: r, copied: false })));
}

function shuffle(s: Pick<GameState, 'seed'>, roles: RoleId[]): RoleId[] {
  const deck = [...roles];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = nextRandom(s, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
