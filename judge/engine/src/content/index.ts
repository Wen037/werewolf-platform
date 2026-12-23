import type { Content } from '../contract/index.ts';
import { boards, nightOrder } from './boards.ts';
import { campOfCards } from './camps.ts';
import { causes } from './causes.ts';
import { combos } from './combos.ts';
import { roles } from './roles.ts';
import { defaultWins, options, wins } from './rules.ts';
import { points, scoring } from './scoring.ts';
import { notices } from './skills/gifts.ts';
import { skills } from './skills/index.ts';

export const content = { causes, skills, roles, combos, campOfCards, nightOrder, notices, options, wins, defaultWins, points, scoring, boards } satisfies Content;
