import { NightSkill, type CauseId, type DeathListener, type GameContext, type GameView, type Seat, type Target } from '../../contract/index.ts';

/** 梦游的人当晚不怕的死因。无视一切保护的（完杀）、跟着别人出局的（殉情）照样出局。 */
const HARMLESS: CauseId[] = ['knife', 'poison', 'hunted', 'hexed', 'exposed', 'divined', 'traded', 'bitten', 'danced'];

/**
 * 摄梦：每晚必须选一名其他人梦游，对方不知情，当晚不受伤害。连续两晚梦游就出局，不管是不是同一个人摄的。
 * 板子的规则 dreamsAddUp 打开时，同一晚被两个人摄到也出局。
 * 自己夜里出局，当晚梦游的人跟着出局。
 */
export class Dream extends NightSkill implements DeathListener {
  readonly id = 'dream';
  override readonly required = true;
  protected use(g: GameContext, me: Seat, [{ seat }]: Target[]) {
    if (this.dreamt(g, seat, g.s.round - 1) || (g.s.rules.dreamsAddUp && this.dreamt(g, seat, g.s.round))) g.attack('dreamed', seat, me);
    else g.protect(seat, HARMLESS, me);
    return { sleeper: seat };
  }
  /** 从记录里看，因为两个人先后摄同一人也算。sleeper 是换过号码以后真正梦游的人。 */
  private dreamt(g: GameView, seat: Seat, night: number) {
    return g.s.log.some((e) => e.type === this.id && e.night === night && e.sleeper === seat);
  }
  override info(g: GameView, me: Seat) {
    const { last, lastRound } = g.usage(me, this.id);
    return { dreamt: lastRound === g.s.round - 1 ? last[0] ?? null : null };
  }
  onDeath(g: GameContext, me: Seat) {
    const { hit: [sleeper], lastRound } = g.usage(me, this.id);
    return sleeper && lastRound === g.s.round && g.s.phase.kind === 'night' ? [{ seat: sleeper, cause: 'dreamed' }] : [];
  }
}
