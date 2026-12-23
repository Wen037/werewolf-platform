import { PassiveSkill, type SkillId, type ExileListener, type GameContext, type GameView, type Seat, type SkillReplacer, type TieListener, type VerdictListener } from '../../contract/index.ts';
import { isWolf, otherWolfAlive } from '../camps.ts';

/** 白痴：被放逐时翻牌免死，之后不能投票、不能被投、不能持有警徽 */
export class Flip extends PassiveSkill implements ExileListener {
  readonly id = 'flip';
  onExile(g: GameContext, me: Seat) {
    g.revoke(me, ['vote', 'beVoted', 'badge']);
    g.markKnown(me);
    g.log(true, 'idiotRevealed', { seat: me });
    return true;
  }
}

/** 警犬：侦探指定的是好人，当晚能咬死一人；是狼人，当晚能查一人好坏 */
export class Hound extends PassiveSkill implements VerdictListener {
  readonly id = 'hound';
  onVerdict(g: GameContext, me: Seat, target: Seat) {
    g.grant(me, isWolf(g, target) ? 'checkCamp' : 'bite', { rounds: 1 });
  }
}

/** 血月使徒是最后一狼时被放逐：翻牌，多活一夜，下一次天亮才出局 */
export class LastStand extends PassiveSkill implements ExileListener {
  readonly id = 'lastStand';
  onExile(g: GameContext, me: Seat) {
    if (otherWolfAlive(g, me)) return false;
    g.reveal(me);
    g.log(true, 'lastStand', { seat: me });
    g.doom(me, 'bloodMoon');
    return true;
  }
  override worked(g: GameView, me: Seat) {
    return g.at(me).causes.includes('bloodMoon');
  }
}

/** 被觉醒石像鬼转化的人：狼队都出局后，失去原来的技能，改为带刀 */
export class Turned extends PassiveSkill implements SkillReplacer {
  readonly id = 'turned';
  keepsOnly(g: GameView) {
    return g.teamAlive() ? null : [this.id, 'knife'];
  }
}

/** 替罪羊：放逐投票再次平票时，由他出局 */
export class StandIn extends PassiveSkill implements TieListener {
  readonly id = 'standIn';
  onTie(g: GameContext, me: Seat) {
    g.log(true, 'standIn', { seat: me });
    return true;
  }
}

/** 金宝宝每晚睁眼，看到其他金宝宝 */
export class MeetBabies extends PassiveSkill {
  readonly id = 'meetBabies';
  override info(g: GameView) {
    return { babies: g.s.players.map((p) => p.seat).filter((x) => g.has(x, this.id)) };
  }
}

/** 查看状态：每晚睁眼，只看自己的出局技能今晚还能不能发动。不说原因，也不透露自己有没有中刀。 */
export class ExitStatus extends PassiveSkill {
  readonly id: SkillId;
  /** 看哪个技能 */
  private readonly watched: SkillId;
  /** 给界面的名字 */
  private readonly label: string;
  constructor(id: SkillId, watched: SkillId, label: string) {
    super();
    this.id = id;
    this.watched = watched;
    this.label = label;
  }
  override info(g: GameView, me: Seat) {
    return { [this.label]: g.has(me, this.watched) && !g.isSilenced(me) };
  }
}
