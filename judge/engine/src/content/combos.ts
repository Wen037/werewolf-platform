import type { Combo } from '../contract/index.ts';
import { roles } from './roles.ts';
import * as k from './skills/index.ts';

/** 组合：每人几张牌的板子里，看手牌算出来的身份 */
export const combos = {
  /** 金宝宝：手上全是普通村民。每晚睁眼互认，可以商量。 */
  goldenBaby: { fits: (cards) => cards.every((r) => r === roles.villager), group: 'goldenBaby', night: { goldenBaby: [k.meetBabies] } },
  /** 金刚狼：手上全是普通狼人 */
  steelWolf: { fits: (cards) => cards.every((r) => r === roles.wolf), night: { wolves: [k.slaughter] } },
} satisfies Record<string, Combo>;
