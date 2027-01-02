import {
  isNightUsable, NightSkill, PassiveSkill, type CauseId, type DeathDelayer, type DuskListener, type ElectionBreakListener, type ExileListener, type GameContext, type GameView, type Seat, type TalkEndListener,
} from '../../contract/index.ts';
import { otherWolfAlive } from '../camps.ts';

const MASKED = 'maskedMan';

/**
 * 盗宝大师：每晚从三张底牌里选一张，不能和昨晚一样，不选就随机。
 * 到下一夜选牌之前，被查具体身份就是这张牌。神职牌的技能当场得到，只能用这一个昼夜；狼人牌和平民牌没有技能。
 */
export class PickCard extends NightSkill {
  readonly id = 'pickCard';
  override readonly pick = 0;
  override readonly required = true;
  override choicesFor(g: GameView, me: Seat) {
    const last = this.lastCard(g, me);
    return (g.s.buried ?? []).filter((r) => r !== last);
  }
  /** 昨晚选的牌 */
  private lastCard(g: GameView, me: Seat) {
    return g.s.log.find((e) => e.type === this.id && e.by === me && e.night === g.s.round - 1)?.choice;
  }
  protected use(g: GameContext, me: Seat, _targets: unknown, card?: string) {
    g.disguise(me, card!);
    for (const k of g.role(card!).mimicGives) if (g.role(card!).group === 'god') g.grant(me, k.id, { now: isNightUsable(k), rounds: 1 });
    return { choice: card };
  }
  override info(g: GameView, me: Seat): Record<string, unknown> {
    const lastCard = this.lastCard(g, me);
    return lastCard === undefined ? {} : { lastCard };
  }
}

/** 蒙面人：夜里要出局时先留下，白天发完言翻牌出局，不投票。警长竞选被打断，就和昨夜的死讯一起公布，不翻牌。白天出局照常。 */
export class Wounded extends PassiveSkill implements DeathDelayer, TalkEndListener, ElectionBreakListener, DuskListener {
  readonly id = 'wounded';
  delays(g: GameContext, me: Seat, cause: CauseId) {
    if (g.s.phase.kind !== 'night') return false;
    if (!this.cause(g, me)) g.log(false, this.id, { by: me, cause });
    return true;
  }
  /** 今晚伤到他的死因 */
  private cause(g: GameView, me: Seat): CauseId | undefined {
    return g.s.log.find((e) => e.type === this.id && e.by === me && e.night === g.s.round)?.cause as CauseId | undefined;
  }
  onTalkEnd(g: GameContext, me: Seat) {
    if (!this.leaves(g, me)) return [];
    g.reveal(me);
    return this.leave(g, me);
  }
  /** 看起来和夜里出局的人一样，所以不另外公布 */
  onElectionBreak(g: GameContext, me: Seat) {
    return this.leaves(g, me) ? this.fall(g, me) : [];
  }
  /** 白天被打断，没有发完言，也在入夜前出局 */
  onDusk(g: GameContext, me: Seat) {
    return this.leaves(g, me) ? this.leave(g, me) : [];
  }
  private leaves(g: GameView, me: Seat): boolean {
    const cause = this.cause(g, me);
    return cause !== undefined && !g.isProtected(me, cause);
  }
  private leave(g: GameContext, me: Seat): Seat[] {
    g.log(true, 'woundedLeaves', { seat: me });
    return this.fall(g, me);
  }
  private fall(g: GameContext, me: Seat): Seat[] {
    const cause = this.cause(g, me)!;
    return g.strike(me, cause, this.by(g, me, cause));
  }
  /** 谁伤的，计分用 */
  private by(g: GameView, me: Seat, cause: CauseId): Seat | undefined {
    const dreamer = g.s.log.find((e) => e.type === 'dream' && e.night === g.s.round && e.sleeper === me)?.by as Seat | undefined;
    return g.s.night.attacks.find((x) => x.cause === cause && x.target === me)?.by[0] ?? (cause === 'dreamed' ? dreamer : undefined);
  }
}

/** 盗宝大师是最后一狼，昨晚选了蒙面人：被放逐也留在场上，下一夜多一刀 */
export class MaskedStand extends PassiveSkill implements ExileListener {
  readonly id = 'maskedStand';
  onExile(g: GameContext, me: Seat) {
    if (g.at(me).disguise !== MASKED || otherWolfAlive(g, me) || g.isProtected(me, 'exile')) return false;
    g.grant(me, 'extraKnife', { step: 'wolves', rounds: 1 });
    g.log(false, this.id, { by: me });
    g.log(true, 'lastStand', { seat: me });
    return true;
  }
}
