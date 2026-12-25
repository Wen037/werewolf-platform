import { isNightEndListener, type NightRecord, type Seat } from '../contract/index.ts';
import type { Deaths, MatchBase } from './ports.ts';

export const emptyNight = (): NightRecord => ({ attacks: [], shields: [], heals: [], swaps: [], teamVotes: {}, groups: [] });

const actors = (list: { by: Seat | null }[]) => list.map((x) => x.by);

type Needs = Pick<MatchBase, 's' | 'content' | 'context' | 'at' | 'listeners' | 'log' | 'cause'> & { deaths: Deaths };

/** 夜间结算：按死因的先后逐个结算，每有一人出局就判定一次胜负 */
export class NightResolver {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }

  resolve() {
    const { m } = this;
    for (const { seat, skill } of m.listeners(isNightEndListener)) skill.onNightEnd(m.context, seat);
    const order = Object.keys(m.content.causes);
    const last = (seat: Seat) => (m.context.roleOf(seat).settlesLast ? 1 : 0);
    const attacks = [...m.s.night.attacks].sort(
      (a, b) => last(a.target) - last(b.target) || order.indexOf(a.cause) - order.indexOf(b.cause),
    );
    // 当场出局的，提到比它晚发生的伤害前面。night.attacks 按发生的先后记
    const at = (x: (typeof attacks)[number]) => m.s.night.attacks.indexOf(x);
    for (const x of attacks.filter((a) => m.cause(a.cause).immediate)) {
      attacks.splice(attacks.indexOf(x), 1);
      const later = attacks.findIndex((a) => at(a) > at(x));
      attacks.splice(later < 0 ? attacks.length : later, 0, x);
    }
    const dead = attacks.flatMap((x) => this.settle(x));
    // 延后出局的人，等这一夜都结算完才出局
    for (const { seat, cause } of m.s.doomed.splice(0)) dead.push(...m.deaths.strike(seat, cause));
    m.s.unannounced = [...new Set(dead)].sort((a, b) => a - b);
    m.log(false, 'nightSettled', {
      dead: m.s.unannounced.map((seat) => ({
        seat, causes: [...m.at(seat).lost.filter((x) => x.night === m.s.round).flatMap((x) => x.causes), ...m.at(seat).causes],
      })),
      alive: m.s.players.filter((p) => p.alive).map((p) => p.seat),
      over: m.s.winner !== null,
    });
  }

  /** 结算一次伤害，返回因此出局的人 */
  private settle({ cause, target, by }: NightRecord['attacks'][number]): Seat[] {
    const { deaths, s } = this.m;
    const guards = actors(s.night.shields.filter((x) => x.target === target && x.blocks.includes(cause)));
    const healers = actors(s.night.heals.filter((x) => x.target === target && x.cures.includes(cause)));
    // 又守又救是奶死，板子可以关掉；只守或只救就不死
    const overlap = s.rules.guardSaveClash && guards.length > 0 && healers.length > 0;
    if (!overlap && guards.length + healers.length > 0) {
      deaths.deed('saved', target, cause, guards);
      deaths.deed('healed', target, cause, healers);
      return [];
    }
    const wasAlive = this.m.at(target).alive;
    const dead = deaths.strike(target, cause, overlap ? ([...by, ...guards, ...healers].filter((x) => x !== null)) : by);
    if (!dead.length && wasAlive) deaths.deed('saved', target, cause, actors(deaths.protections(target, cause)));
    return dead;
  }
}
