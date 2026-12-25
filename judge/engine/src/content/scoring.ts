import type { Deed, GameView, RoleId, ScoreItem, ScoreRule, Seat } from '../contract/index.ts';
import { GOOD, isGood, isWolf, WOLF } from './camps.ts';

/** 默认分值。板子可以用 points 改其中任何一项。 */
export const points = {
  /** 胜利方、失败方的基础分 */
  win: 3,
  lose: -3,
  /** 好人投票放逐了敌方、好人 */
  voteEnemy: 0.5,
  voteGood: -0.5,
  /** 神技能的正收益、负收益 */
  skillGood: 0.5,
  skillBad: -0.5,
  /** 狼人第一天当选警长 */
  wolfSheriff: 0.5,
  /** 狼美人殉情带走了好人；带走狼可能是战术，不加不扣 */
  charmGood: 0.5,
  /** 预言家：第一天当选警长；第一天被放逐；第一天以后每多活一天 */
  seerSheriff: 0.5,
  seerExiled: -0.5,
  seerSurvived: 0.5,
  /** 孤独少女跟随狼时：被放逐、被刀 */
  followerExiled: 0.5,
  followerKnifed: -0.5,
  /** 功能狼的功能没发挥作用，就被神的技能带走 */
  wolfCountered: -0.5,
} satisfies Record<string, number>;

type Item = ScoreItem & { key: keyof typeof points };
const seats = (g: GameView) => g.s.players.map((p) => p.seat);
/** 是不是这些角色。一人几张牌时身份会换，不套用只针对某个角色的计分。 */
const playedAs = (g: GameView, x: Seat, roles: RoleId[]) => g.at(x).cards.length + g.at(x).lost.length === 1 && roles.includes(g.at(x).role);
const when = ({ night, day }: { night?: number; day?: number }) => (night ? { night } : { day });

/** 胜负的基础分 */
export class BaseScore implements ScoreRule {
  items(g: GameView): Item[] {
    return seats(g).map((seat) => ({ seat, key: g.s.winners.includes(seat) ? 'win' : 'lose' }));
  }
}

/**
 * 投票：只看最后决定放逐的那一轮。狼人，以及胜负随狼人或第三方的人，投谁都不加不扣。
 * noBonus 里的角色投出狼不加分，投出好人照样扣。
 */
export class VoteScore implements ScoreRule {
  private readonly noBonus: RoleId[];
  constructor(noBonus: RoleId[] = []) {
    this.noBonus = noBonus;
  }
  items(g: GameView): Item[] {
    return g.s.log.filter((e) => e.type === 'exiled' && !e.instead).flatMap(({ day, seat }) => {
      const target = seat as Seat;
      const ballot = g.s.log.findLast((e) => e.type === 'exileVote' && e.day === day)!.votes as Record<Seat, Seat | null>;
      return Object.keys(ballot).map(Number)
        .filter((voter) => ballot[voter] === target && g.sideOf(voter) === GOOD)
        .map((voter): Item => ({ seat: voter, key: isGood(g, target) ? 'voteGood' : 'voteEnemy', target, day }))
        .filter((x) => x.key === 'voteGood' || !playedAs(g, x.seat, this.noBonus));
    });
  }
}

/**
 * 神技能：让狼出局、守住好人是正收益；让好人出局是负收益。守住狼是出于善意，不加不扣；女巫用解药救活人，救谁都不加不扣。
 * 奶死算守卫和女巫两个人让他出局：奶死狼各加分，奶死好人各扣分。
 */
export class SkillScore implements ScoreRule {
  items(g: GameView): Item[] {
    const neutral = (d: Deed) => d.kind === 'healed' || (d.kind === 'saved' && !isGood(g, d.target));
    return g.s.deeds.filter((d) => isGood(g, d.by) && !neutral(d)).map((d) => ({
      seat: d.by, key: isGood(g, d.target) === (d.kind === 'saved') ? 'skillGood' : 'skillBad', target: d.target, ...when(d),
    }));
  }
}

/** 带走别人的狼（狼美人）：带走好人加分，带走狼不加不扣 */
export class CharmScore implements ScoreRule {
  items(g: GameView): Item[] {
    return g.s.deeds.filter((d) => d.cause === 'lovesick' && isWolf(g, d.by) && isGood(g, d.target))
      .map((d) => ({ seat: d.by, key: 'charmGood', target: d.target, ...when(d) }));
  }
}

/** 预言家：第一天拿到警徽加分，第一天被放逐扣分，以后每多活过一夜、天亮还在就加分。被转化成狼后不算。 */
export class SeerScore implements ScoreRule {
  private readonly roles: RoleId[];
  constructor(roles: RoleId[]) {
    this.roles = roles;
  }
  items(g: GameView): Item[] {
    const mine = seats(g).filter((x) => playedAs(g, x, this.roles) && isGood(g, x));
    // 从白天开始的板子，第一天是 0
    const first = g.s.rules.guessRoles ? 0 : 1;
    return mine.flatMap((seat) => g.s.log.flatMap((e): Item[] => {
      if (e.day === 1 && e.seat === seat && e.type === 'sheriffElected') return [{ seat, key: 'seerSheriff', day: 1 }];
      if (e.day === first && e.seat === seat && e.type === 'exiled') return [{ seat, key: 'seerExiled', day: first }];
      const lived = e.type === 'nightSettled' && e.night! > 1 && !e.over && (e.alive as Seat[]).includes(seat);
      return lived ? [{ seat, key: 'seerSurvived', day: e.night }] : [];
    }));
  }
}

/** 胜负跟随狼的人（孤独少女）：被放逐加分，被刀扣分 */
export class FollowerScore implements ScoreRule {
  items(g: GameView): Item[] {
    return seats(g).filter((x) => g.at(x).follows !== null && g.sideOf(x) === WOLF).flatMap((seat): Item[] => {
      const { causes } = g.at(seat);
      if (causes.includes('exile')) return [{ seat, key: 'followerExiled' }];
      return causes.includes('knife') ? [{ seat, key: 'followerKnifed' }] : [];
    });
  }
}

/** 狼人第一天当选警长 */
export class WolfSheriffScore implements ScoreRule {
  items(g: GameView): Item[] {
    return g.s.log.filter((e) => e.type === 'sheriffElected' && e.day === 1 && isWolf(g, e.seat as Seat))
      .map((e) => ({ seat: e.seat as Seat, key: 'wolfSheriff', day: 1 }));
  }
}

/** 功能狼没发挥作用就被神的技能带走；被两个神同时带走也只扣一次 */
export class WolfCounteredScore implements ScoreRule {
  items(g: GameView): Item[] {
    const wasted = (x: Seat) => {
      const { camp, feature } = g.roleOf(x);
      return camp === WOLF && feature.length > 0 && !feature.some((k) => k.worked(g, x));
    };
    return g.s.deeds.filter((d) => d.kind === 'out' && isGood(g, d.by) && wasted(d.target))
      .map((d): Item => ({ seat: d.target, key: 'wolfCountered', target: d.by, ...when(d) }))
      .filter((x, i, all) => all.findIndex((y) => y.seat === x.seat) === i);
  }
}

export const scoring: ScoreRule[] = [
  new BaseScore(), new VoteScore(['seer']), new SkillScore(), new CharmScore(), new SeerScore(['seer']), new FollowerScore(),
  new WolfSheriffScore(), new WolfCounteredScore(),
];
