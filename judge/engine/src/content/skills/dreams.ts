import { NightSkill, type CauseId, type DeathListener, type GameContext, type GameView, type Seat, type Target } from '../../contract/index.ts';

/** 梦游的人当晚不怕的死因。无视一切保护的（完杀）、跟着别人出局的（殉情）照样出局。 */
const HARMLESS: CauseId[] = ['knife', 'poison', 'hunted', 'hexed', 'exposed', 'divined', 'traded', 'bitten', 'danced'];

/**
 * 摄梦：每晚必须选一名其他人梦游，对方不知情，当晚不受伤害。连续两晚梦游就出局，不管是不是同一个人摄的。
 * 有狼学了摄梦时，同一晚被两个人摄到也出局。
 * 自己夜里出局，当晚梦游的人跟着出局。
 */
export class Dream extends NightSkill implements DeathListener {
  readonly id = 'dream';
  override readonly required = true;
  protected use(g: GameContext, me: Seat, [{ seat }]: Target[]) {
    if (g.at(me).role === 'treasureMaster') {
      // 换牌不会中断连续摄梦。梦游仍然挡刀挡毒，梦亡本身不在保护范围内。
      g.protect(seat, HARMLESS, me);
      if (this.previous(g, me) === seat) g.attack('dreamed', seat, me);
      return { sleeper: seat };
    }
    if (this.dreamt(g, seat, g.s.round - 1) || this.dreamt(g, seat, g.s.round)) g.attack('dreamed', seat, me);
    else g.protect(seat, HARMLESS, me);
    return { sleeper: seat };
  }
  /** 从记录里看，因为两个人先后摄同一人也算。sleeper 是换过号码以后真正梦游的人。 */
  private dreamt(g: GameView, seat: Seat, night: number) {
    return g.s.log.some((e) => e.type === this.id && e.night === night && e.sleeper === seat);
  }
  private previous(g: GameView, me: Seat): Seat | null {
    const last = g.s.log.findLast((e) => e.type === this.id && e.by === me && e.night !== g.s.round);
    return typeof last?.sleeper === 'number' ? last.sleeper : null;
  }
  override info(g: GameView, me: Seat) {
    if (g.at(me).role === 'treasureMaster') return { dreamt: this.previous(g, me) };
    const { last, lastRound } = g.usage(me, this.id);
    return { dreamt: lastRound === g.s.round - 1 ? last[0] ?? null : null };
  }
  onDeath(g: GameContext, me: Seat) {
    const { hit: [sleeper], lastRound } = g.usage(me, this.id);
    return sleeper && lastRound === g.s.round && g.s.phase.kind === 'night' ? [{ seat: sleeper, cause: 'dreamed' }] : [];
  }
}
