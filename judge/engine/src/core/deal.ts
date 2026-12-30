import { need, type BoardConfig, type Card, type Content, type GameState, type RoleId, type Seat, type StepId } from '../contract/index.ts';
import { nextRandom } from './random.ts';

/** 固定放最后的牌排到最后，其余顺序不变 */
export const lastCardsLast = (content: Content, cards: Card[]): Card[] =>
  [false, true].flatMap((last) => cards.filter((c) => content.roles[c.role].alwaysLast === last));

export const combosOf = (content: Content, cards: Card[]) =>
  cards.length < 2 ? [] : Object.keys(content.combos).filter((id) => content.combos[id].fits(cards.map((c) => content.roles[c.role])));

/** 发到人手上的牌有几张 */
export const dealtCount = (b: BoardConfig): number => b.roles.length - (b.buries?.length ?? 0);

/** 从 all 里去掉 some，一张对一张 */
function without(all: RoleId[], some: RoleId[]): RoleId[] {
  const rest = [...all];
  for (const r of some) if (rest.includes(r)) rest.splice(rest.indexOf(r), 1);
  return rest;
}

/** 扣下的底牌：每组随机一张。发给人的牌已经指定时，剩下的就是。 */
export function bury(s: Pick<GameState, 'seed'>, b: BoardConfig, fixed?: RoleId[]): RoleId[] {
  if (!b.buries) return [];
  return fixed ? without(b.roles, fixed) : b.buries.map((group) => group[nextRandom(s, group.length)]);
}

/** 发牌：洗牌，每人几张，复刻牌变成同一人的另一张；没凑出板子要的组合就重发。fixed 是测试指定的牌，不洗也不重发。buried 是扣下的底牌。 */
export function deal(content: Content, s: Pick<GameState, 'seed'>, b: BoardConfig, fixed?: RoleId[], buried: RoleId[] = []): Card[][] {
  const each = b.cardsEach ?? 1;
  for (let i = 0; i < 1000; i++) {
    const deck = fixed ?? shuffle(s, without(b.roles, buried));
    const hands = Array.from({ length: deck.length / each }, (_, x) => handOf(content, deck.slice(x * each, (x + 1) * each)));
    const found = hands.flatMap((cards) => combosOf(content, cards));
    const count = (list: string[], id: string) => list.filter((x) => x === id).length;
    const { mustDeal = [], mustNotDeal = [] } = b;
    if (fixed || (mustDeal.every((id) => count(found, id) >= count(mustDeal, id)) && !mustNotDeal.some((id) => found.includes(id)))) return hands;
  }
  need(false, 'badBoard'); // 牌里凑不出要的组合
  return [];
}

/**
 * 有人看到的不是自己的真身份（例如灯影预言家）时，同一步的人各用一个时段，免得抬头互相看到。
 * 先后是随机的，整局不变，从编号看不出真假；有人出局后，他的时段照走。
 */
export function splitTurns(content: Content, s: GameState) {
  const has = (seat: Seat, step: StepId) => s.players[seat - 1].cards.some((c) => step in content.roles[c.role].night);
  const fooled = s.players.flatMap((p) => p.cards).map((c) => content.roles[c.role]).filter((r) => r.selfRole);
  for (const step of new Set(fooled.flatMap((r) => Object.keys(r.night)))) {
    const seats = s.players.map((p) => p.seat).filter((x) => has(x, step));
    if (seats.length < 2) continue;
    const turns = shuffle(s, seats).map((seat, i) => ({ step, number: i + 1, seat }));
    for (const t of turns) s.turns[`${step}${t.number}`] = t;
    s.steps = s.steps.flatMap((x) => (x === step ? turns.map((t) => `${step}${t.number}`) : [x]));
  }
}

function handOf(content: Content, roles: RoleId[]): Card[] {
  const copies = (r: RoleId) => content.roles[r].copiesCard;
  const original = roles.find((r) => !copies(r));
  return lastCardsLast(content, roles.map((r) => (copies(r) && original ? { role: original, copied: true } : { role: r, copied: false })));
}

function shuffle<T>(s: Pick<GameState, 'seed'>, list: T[]): T[] {
  const deck = [...list];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = nextRandom(s, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
