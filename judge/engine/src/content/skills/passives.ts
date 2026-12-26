import {
  PassiveSkill, type BoardConfig, type CauseId, type DeathDelayer, type DuskListener, type ExileListener, type GameContext, type GameView, type NewsListener, type NightfallListener, type OmenTeller, type Seat,
  type SkillId, type SkillReplacer, type TalkEndListener, type TargetedListener, type TieListener, type VerdictListener,
} from '../../contract/index.ts';
import { isWolf, otherWolfAlive, WOLF } from '../camps.ts';

/** 白痴：被放逐时翻牌免死，之后不能投票、不能被投、不能持有警徽 */
export class Flip extends PassiveSkill implements ExileListener {
  readonly id = 'flip';
  onExile(g: GameContext, me: Seat) {
    if (g.isProtected(me, 'exile')) return false;
    g.revoke(me, ['vote', 'beVoted', 'badge']);
    g.markKnown(me);
    g.log(true, 'idiotRevealed', { seat: me });
    return true;
  }
}

/**
 * 白猫：第一次要出局时翻牌留下。夜里要出局，天亮发完言就出局，不投票；白天要出局，到下一次放逐投票之后才出局。
 * 中间什么都伤不到他，不能被投，也不能被任何技能选中。
 * 夜里翻的牌，公布死讯时才让大家知道。进了狼队以后不再翻牌。
 */
export class ExtraLife extends PassiveSkill implements DeathDelayer, TalkEndListener, DuskListener, NewsListener {
  readonly id = 'extraLife';
  delays(g: GameContext, me: Seat, cause: CauseId) {
    if (cause === LEAVES) return false;
    if (stays(g, me)) return true;
    if (g.at(me).turned) return false;
    const { phase, round } = g.s;
    // 今天的放逐投票还没过，就留到今天；已经过了，或者白天在这一刻被打断，就留到明天
    const until = phase.kind === 'night' || (phase.kind === 'skills' && phase.then !== 'night') ? round : round + 1;
    g.record(me, this.id, []);
    g.revoke(me, ['beVoted', 'beChosen']);
    g.log(false, this.id, { by: me, until });
    if (phase.kind !== 'night') this.show(g, me);
    return true;
  }
  onNews(g: GameContext, me: Seat) {
    if (stays(g, me) && !g.s.log.some((e) => e.type === SHOWN && e.seat === me)) this.show(g, me);
  }
  private show(g: GameContext, me: Seat) {
    g.markKnown(me);
    g.log(true, SHOWN, { seat: me });
  }
  private turned(g: GameView, me: Seat) {
    return g.s.log.find((e) => e.type === this.id && e.by === me);
  }
  onTalkEnd(g: GameContext, me: Seat) {
    return this.turned(g, me)?.night === g.s.round ? this.leave(g, me) : [];
  }
  onDusk(g: GameContext, me: Seat) {
    const turned = this.turned(g, me);
    return turned && (turned.until as number) <= g.s.round ? this.leave(g, me) : [];
  }
  private leave(g: GameContext, me: Seat) {
    g.log(true, 'catLeaves', { seat: me });
    return g.strike(me, LEAVES);
  }
}
const LEAVES = 'departed';
const SHOWN = 'catRevealed';
/** 翻了牌、还留在场上的白猫 */
export const stays = (g: GameView, seat: Seat) => g.usage(seat, 'extraLife').times > 0;

/** 河豚夜里被狼刀出局：公布死讯时翻牌，狼美人当天带不走人。被毒就不翻。 */
export class Venom extends PassiveSkill implements NewsListener {
  readonly id = 'venom';
  onNews(g: GameContext, me: Seat, died: boolean) {
    const { causes } = g.at(me);
    if (!died || !causes.includes('knife') || causes.includes('poison')) return;
    g.markKnown(me);
    g.log(true, this.id, { seat: me });
  }
}

/** 咒狐：狼刀不死；被预言家或幸运儿查好坏就出局 */
export class Divined extends PassiveSkill implements TargetedListener {
  readonly id = 'divined';
  override readonly immune = ['knife'];
  onTargeted(g: GameContext, me: Seat, skill: SkillId, by: Seat) {
    if (['checkCamp', 'giftCheck'].includes(skill)) g.attack('divined', me, by);
  }
}

/** 熊：左右最近的存活玩家里有狼，天亮就咆哮。觉醒隐狼模仿过别人，就看他模仿的身份。 */
export class Roar extends PassiveSkill implements OmenTeller {
  readonly id = 'roar';
  omen(g: GameView, me: Seat) {
    const ring = g.s.players.filter((p) => p.alive).map((p) => p.seat);
    const i = ring.indexOf(me);
    return [ring.at(i - 1)!, ring[(i + 1) % ring.length]].some((x) => x !== me && this.scent(g, x) === WOLF);
  }
  private scent(g: GameView, seat: Seat) {
    const { disguise } = g.at(seat);
    return disguise === null ? g.seenCamp(seat) : g.role(disguise).camp;
  }
}

/** 狼鸦之爪：入夜时场上的狼不超过两只（算上他），就进狼队，并得到一次觉醒爪击 */
export class RavenJoin extends PassiveSkill implements NightfallListener {
  readonly id = 'ravenJoin';
  onNightfall(g: GameContext, me: Seat) {
    if (g.has(me, 'ravenClaw') || g.s.players.filter((p) => p.alive && isWolf(g, p.seat)).length > 2) return;
    g.grant(me, 'ravenClaw', { step: 'ravenClaw', now: true });
    // 谍影重重里猜对就已经入队，这时只得到爪击
    if (g.inTeam(me)) return;
    g.grant(me, 'wolfVote', { step: 'wolves', now: true });
    g.log(false, 'ravenJoined', { by: me });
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
    // 已经多活过一次，被守住才留到现在
    if (otherWolfAlive(g, me) || g.isProtected(me, 'exile') || g.s.doomed.some((x) => x.seat === me)) return false;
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

/** 金宝宝睁眼时看到其他金宝宝。法官只在第一夜叫他们。 */
export class MeetBabies extends PassiveSkill {
  readonly id = 'meetBabies';
  override info(g: GameView) {
    return { babies: g.s.players.map((p) => p.seat).filter((x) => g.has(x, this.id)) };
  }
}

/** 猎人每晚睁眼，只看自己今晚有没有被恐惧。不提中毒、梦游和中刀，所以出局前不会提前知道。 */
export class FearStatus extends PassiveSkill {
  readonly id = 'fearStatus';
  /** 没有梦魇就没有事要告诉他，不叫。谍影重重照样叫，他要靠这一步认出自己。 */
  override wakesOn(board: BoardConfig) {
    return board.roles.includes('nightmare') || !!board.rules?.guessRoles;
  }
  /** 被恐惧时，引擎只告诉他被封了，不走这里 */
  override info(g: GameView) {
    return g.s.players.some((p) => [...p.lost, ...p.cards].some((c) => c.role === 'nightmare')) ? { feared: false } : {};
  }
}
