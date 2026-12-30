import type { CampId, GameView, Option, WinCondition } from '../contract/index.ts';
import { FOX, GOOD, WOLF } from './camps.ts';

/** 板子可以调的规则。界面可以直接按这张表列出选项。 */
export const options = {
  sheriff: { values: [true, false], byDefault: () => true },
  /** 警长放逐投票算几票 */
  sheriffVotes: { values: [1, 1.5, 2], byDefault: () => 1.5 },
  /** 双曝吞警徽是 2，单曝是 1 */
  badgeLostAtSelfDestruct: { values: [1, 2], byDefault: (players) => (players >= 12 ? 2 : 1) },
  /** 奶死：同一人又被守护又被解药救，还是会死。关掉就是不死。 */
  guardSaveClash: { values: [true, false], byDefault: () => true },
  /** 机械守卫（觉醒隐狼或装甲狼模仿了守卫）守住的人被毒：盾毒（毒没有用）、弹毒（出局的是下毒的人）。普通守卫一直挡不住毒。 */
  wolfGuard: { values: ['blocks', 'bounces'], byDefault: () => 'blocks' },
  /** 白天从谁旁边开始发言：警长（警左、警右），或者昨晚的死者（死左、死右）。昨晚不是刚好一人出局时，都按警长算。 */
  speakingFrom: { values: ['sheriff', 'dead'], byDefault: () => 'sheriff' },
  /** 狼队第一夜能不能刀人 */
  firstKnife: { values: [true, false], byDefault: () => true },
  /** 查具体身份的人能不能重复查同一人 */
  recheck: { values: [true, false], byDefault: () => false },
  /** 代替放逐投票的人（侦探）超时没有指定：判违规离场，或者不处罚；当天都没有人被放逐 */
  verdictTimeout: { values: ['disqualify', 'noExile'], byDefault: () => 'disqualify' },
  /** 谍影重重：身份要自己猜 */
  guessRoles: { values: [true, false], byDefault: () => false },
  /** 女巫自救：全程不能、仅首夜可以、一直可以。12 人板默认不能，人数更少的板子默认首夜可以。 */
  witchSelfSave: { values: ['never', 'firstNight', 'always'], byDefault: (players) => (players >= 12 ? 'never' : 'firstNight') },
} satisfies Record<string, Option>;

/** 某一类人全部出局，camp 就赢；写几类就是任意一类 */
export class AllDead implements WinCondition {
  readonly camp: CampId;
  private readonly kinds: Parameters<GameView['allDead']>[0][];
  constructor(camp: CampId, ...kinds: Parameters<GameView['allDead']>[0][]) {
    this.camp = camp;
    this.kinds = kinds;
  }
  reached(g: GameView) {
    return this.kinds.some((x) => g.allDead(x));
  }
}

/** 好人赢：在场的人手上都没有狼牌了，不管狼牌轮到没有；被转化成狼的人也算狼 */
export class NoWolfCards implements WinCondition {
  readonly camp = GOOD;
  reached(g: GameView) {
    return !g.s.players.some((p) => p.alive && (p.turned?.camp === WOLF || g.hand(p.seat).some((r) => r.camp === WOLF)));
  }
}

/** 好人赢：连续这么多个平安夜。掉一张牌也不算平安夜。 */
export class QuietNights implements WinCondition {
  readonly camp = GOOD;
  readonly atNightEnd = true;
  private readonly nights: number;
  constructor(nights: number) {
    this.nights = nights;
  }
  reached(g: GameView) {
    return (g.s.quietNights ?? 0) >= this.nights;
  }
}

/** 咒狐赢：别的阵营达成条件时，咒狐还在场 */
export class FoxSurvives implements WinCondition {
  readonly camp = FOX;
  reached(g: GameView) {
    const others = (Object.entries(wins) as [string, WinCondition][]).filter(([id, w]) => w !== this && g.s.wins.includes(id));
    return g.s.players.some((p) => p.alive && g.campOf(p.seat) === FOX) && others.some(([, w]) => w.reached(g));
  }
}

export const wins: Record<'wolfKillSide' | 'wolfKillAll' | 'goodKillWolves' | 'wolfKillBabies' | 'goodKillWolfCards' | 'goodKeepQuiet' | 'foxSurvives', WinCondition> = {
  foxSurvives: new FoxSurvives(),
  /** 屠边：平民全部出局，或神职全部出局 */
  wolfKillSide: new AllDead('wolf', { group: 'villager' }, { group: 'god' }),
  /** 屠城：好人全部出局 */
  wolfKillAll: new AllDead('wolf', { camp: 'good' }),
  goodKillWolves: new AllDead('good', { camp: 'wolf' }),
  /** 双身份：金宝宝全部彻底出局 */
  wolfKillBabies: new AllDead('wolf', { group: 'goldenBaby' }),
  goodKillWolfCards: new NoWolfCards(),
  /** 双身份：连续 3 个平安夜 */
  goodKeepQuiet: new QuietNights(3),
};

/** 狼先行动，所以同一刻同时达成时狼人赢，狼人的条件排在前面 */
export const defaultWins = ['wolfKillSide', 'goodKillWolves'];
