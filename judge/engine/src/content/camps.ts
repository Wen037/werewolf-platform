import type { CampId, GameView, Role, Seat } from '../contract/index.ts';

/**
 * 决斗、狩猎、转化、计分等都从这里问「算不算狼」「算不算好人」。
 * 第三方（咒狐）两边都不算。
 */
export const GOOD: CampId = 'good';
export const WOLF: CampId = 'wolf';
/** 咒狐自己一个阵营 */
export const FOX: CampId = 'fox';
export const isGood = (g: GameView, seat: Seat) => g.campOf(seat) === GOOD;
export const isWolf = (g: GameView, seat: Seat) => g.campOf(seat) === WOLF;
/** 除了 me，还有没有活着的狼 */
export const otherWolfAlive = (g: GameView, me: Seat) => g.s.players.some((p) => p.alive && p.seat !== me && isWolf(g, p.seat));
/** 一个人有几张牌时：有一张狼就算狼，否则按第一张 */
export const campOfCards = (cards: Role[]): CampId => (cards.some((r) => r.camp === WOLF) ? WOLF : cards[0].camp);
