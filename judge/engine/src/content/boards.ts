import type { BoardConfig } from '../contract/index.ts';
import type { RoleName } from './roles.ts';

/** 夜间总顺序。加新角色时，把它的步骤插进来，所有板子自动按这个顺序排。 */
export const nightOrder = [
  // 梦魇每晚最先睁眼：先封技能，别人才行动。然后是金宝宝互认、换号码、送技能
  'nightmare', 'goldenBaby', 'magician', 'eclipseConsort', 'alchemist', 'merchant', 'luckyNotice',
  'lonelyGirl', 'gravekeeper', 'dancer', 'masker', 'hiddenWolf', 'armorWolf', 'treasureMaster', 'gargoyle', 'mirror', 'psychic', 'dreamer', 'guard', 'awakenedGuard', 'crow', 'foxKit',
  'wolves', 'awakened', 'wolfWitch', 'wolfBeauty', 'phantomKing', 'witch', 'poisoner', 'witcher',
  // 看开枪状态，要排在用毒之后
  'hunter', 'dog',
  // 先叫到的先结算。纯白之女查死狼人算在狼刀和毒药之后，所以也在它们之后睁眼
  'pureLady', 'seer',
  // 夜里没有事做，只在谍影重重里叫一声，让他认出自己
  'idiot', 'knight', 'detective', 'scapegoat', 'pufferfish', 'whiteCat', 'bear', 'sequencePrince', 'curseFox',
  // 觉醒爪击在下半夜最后
  'ravenClaw',
  // 幸运儿最后行动，行动完才天亮
  'lucky',
];

/** 12 人板：四神、四民，加上狼 */
const twelve = (gods: RoleName[], wolves: RoleName[], villagers: RoleName[] = ['villager']): BoardConfig => {
  const fill = (list: RoleName[], n: number, role: RoleName) => [...list, ...Array<RoleName>(n - list.length).fill(role)];
  return { roles: [...gods, ...fill(villagers, 4, 'villager'), ...fill(wolves, 8 - gods.length, 'wolf')] };
};

const TREASURE_GODS: RoleName[] = ['psychic', 'poisoner', 'maskedMan', 'hunter', 'dreamer'];

/** 双身份的胜利条件 */
const dualWins = ['wolfKillBabies', 'goodKillWolfCards', 'goodKeepQuiet'];

/** 预设板子：只有数据。玩家自定义的板子也是同样的格式。 */
export const boards = {
  /** 预女猎白 */
  classic: twelve(['seer', 'witch', 'hunter', 'idiot'], []),
  /** 预女猎白混：一个平民换成孤独少女（混血儿） */
  classicMixed: twelve(['seer', 'witch', 'hunter', 'idiot'], [], ['lonelyGirl']),
  /** 狼王守卫 */
  wolfKing: twelve(['seer', 'witch', 'hunter', 'guard'], ['wolfKing']),
  /** 魔镜少女，手册叫镜隐迷踪 */
  mirror: twelve(['mirror', 'witch', 'hunter', 'guard'], ['hiddenWolf']),
  /** 机械装甲狼：15 人，五狼五神五民 */
  mechArmor: {
    roles: ['mirror', 'crow', 'dreamer', 'hunter', 'witch', ...Array<RoleName>(5).fill('villager'), 'hiddenWolf', 'armorWolf', ...Array<RoleName>(3).fill('wolf')],
  },
  /** 盗宝大师：15 张牌，扣下一神、一民、一小狼，12 人上场：四神、四民、两小狼、狼王、盗宝大师 */
  treasure: {
    roles: [...TREASURE_GODS, ...Array<RoleName>(5).fill('villager'), ...Array<RoleName>(3).fill('wolf'), 'wolfKing', 'treasureMaster'],
    buries: [TREASURE_GODS, ['villager'], ['wolf']],
    rules: { firstKnife: false },
  },
  /** 狼美人骑士 */
  beauty: twelve(['seer', 'witch', 'guard', 'knight'], ['wolfBeauty']),
  /** 石像鬼守墓人 */
  gargoyle: twelve(['seer', 'witch', 'hunter', 'gravekeeper'], ['gargoyle']),
  /** 侦探怪盗 */
  detective: twelve(['detective', 'dog', 'witch', 'guard'], ['phantomKing']),
  /** 舞者假面 */
  dance: twelve(['seer', 'witch', 'guard', 'dancer'], ['masker']),
  /** 狼王魔术师 */
  magician: twelve(['seer', 'witch', 'hunter', 'magician'], ['wolfKing']),
  /** 狼王摄梦人 */
  dreamer: twelve(['seer', 'witch', 'hunter', 'dreamer'], ['wolfKing']),
  /** 灯影预言家：灯影算平民 */
  lampSeer: twelve(['seer', 'witch', 'guard', 'knight'], ['wolfKing'], ['lampSeer']),
  /** 觉醒石像鬼：五神三狼，首夜转化一人后是四狼 */
  awakenedGargoyle: twelve(['seer', 'witch', 'hunter', 'guard', 'gravekeeper'], ['awakenedGargoyle']),
  /** 血月猎魔人 */
  bloodMoon: twelve(['seer', 'witch', 'idiot', 'witcher'], ['bloodMoon']),
  /** 梦魇守卫 */
  nightmare: twelve(['seer', 'witch', 'hunter', 'guard'], ['nightmare']),
  /** 奇迹商人 */
  merchant: twelve(['seer', 'witch', 'guard', 'merchant'], ['wolfKing']),
  /** 双身份（金宝宝）：9 人，每人两张牌、两条命，至少两个金宝宝。 */
  dualIdentity: {
    cardsEach: 2,
    mustDeal: ['goldenBaby', 'goldenBaby'],
    wins: dualWins,
    roles: [
      ...Array<RoleName>(10).fill('villager'), 'wolf', 'wolf', 'wolfKing', 'copycat',
      'seer', 'witch', 'hunter', 'guard',
    ],
  },
  /** 双身份 6 人：不能有人拿到两张狼人牌，狼王也算 */
  dualIdentitySix: {
    cardsEach: 2,
    mustDeal: ['goldenBaby'],
    mustNotDeal: ['steelWolf'],
    wins: dualWins,
    roles: [...Array<RoleName>(6).fill('villager'), 'wolf', 'wolfKing', 'copycat', 'seer', 'witch', 'hunter'],
  },
  /** 谍影重重：9 人，只看到下家的身份，夜里自己判断要不要睁眼 */
  guessRoles: {
    rules: { guessRoles: true, sheriff: false, witchSelfSave: 'never' },
    roles: ['seer', 'witch', 'hunter', ...Array<RoleName>(3).fill('villager'), ...Array<RoleName>(3).fill('wolf')],
  },
} satisfies Record<string, BoardConfig>;

export type BoardId = keyof typeof boards;
