import { isNightEndListener, isOmenTeller, type NightRecord, type Seat } from '../contract/index.ts';
import type { Deaths, Judge, MatchBase } from './ports.ts';

export const emptyNight = (): NightRecord => ({ attacks: [], shields: [], heals: [], swaps: [], mirrors: [], teamVotes: {}, groups: [] });

const actors = (list: { by: Seat | null }[]) => list.map((x) => x.by);

type Needs = Pick<MatchBase, 's' | 'content' | 'context' | 'at' | 'listeners' | 'log' | 'cause'> & { deaths: Deaths; judge: Pick<Judge, 'nightOver'> };

/** 夜间结算：按死因的先后逐个结算，每有一人出局就判定一次胜负 */
export class NightResolver {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }

  /** 全部人行动完。昨夜的结果要压到白天时，只做这一步。 */
  close() {
    for (const { seat, skill } of this.m.listeners(isNightEndListener)) skill.onNightEnd(this.m.context, seat);
    this.omens();
  }

  /** 板子上有这样的角色，就每天都公布，所以听不出他还在不在 */
  private omens() {
    const { m } = this;
    const dealt = m.s.players.flatMap((p) => [...p.lost, ...p.cards]).flatMap((c) => m.content.roles[c.role].skills.filter(isOmenTeller));
    const answers = m.listeners(isOmenTeller);
    for (const { id } of new Set(dealt)) m.log(true, id, { yes: answers.some((x) => x.skill.id === id && x.skill.omen(m.context, x.seat)) });
  }

  /** 压着的夜晚到白天才结算，但照样算夜里的事 */
  settleLate() {
    const { s } = this.m;
    const { phase } = s;
    s.withheld = false;
    s.phase = { kind: 'night', step: s.steps.length - 1 };
    this.settleAll();
    s.phase = phase;
  }

  settleAll() {
    const { m } = this;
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
    for (const { seat, cause } of m.s.doomed.splice(0)) {
      // 今天被守住，就再多留一天
      if (m.context.isProtected(seat, cause)) m.s.doomed.push({ seat, cause });
      else dead.push(...m.deaths.strike(seat, cause));
    }
    m.s.unannounced = [...new Set(dead)].sort((a, b) => a - b);
    m.s.quietNights = m.s.unannounced.length ? 0 : (m.s.quietNights ?? 0) + 1;
    m.judge.nightOver();
    m.log(false, 'nightSettled', {
      dead: m.s.unannounced.map((seat) => ({
        seat, causes: [...m.at(seat).lost.filter((x) => x.night === m.s.round).flatMap((x) => x.causes), ...m.at(seat).causes],
      })),
      alive: m.s.players.filter((p) => p.alive).map((p) => p.seat),
      over: m.s.winner !== null,
    });
  }

  /** 结算一次伤害，返回因此出局的人。bounced：已经弹回过一次，不会再弹 */
  private settle({ cause, target, by }: NightRecord['attacks'][number], bounced = false): Seat[] {
    const { deaths, s } = this.m;
    const shields = s.night.shields.filter((x) => x.target === target && x.blocks.includes(cause));
    const guards = actors(shields);
    const healers = actors(s.night.heals.filter((x) => x.target === target && x.cures.includes(cause)));
    // 又守又救是奶死，板子可以关掉；只守或只救就不死
    const overlap = s.rules.guardSaveClash && guards.length > 0 && healers.length > 0;
    if (!overlap && guards.length + healers.length > 0) {
      deaths.deed('saved', target, cause, guards);
      deaths.deed('healed', target, cause, healers);
      if (bounced || !shields.some((x) => x.bounces?.includes(cause))) return [];
      return by.flatMap((x) => {
        this.m.log(false, 'bounced', { by: x, target, cause });
        return this.settle({ cause, target: x, aimed: x, by: [x] }, true);
      });
    }
    const wasAlive = this.m.at(target).alive;
    const dead = deaths.strike(target, cause, overlap ? ([...by, ...guards, ...healers].filter((x) => x !== null)) : by);
    if (!dead.length && wasAlive) deaths.deed('saved', target, cause, actors(deaths.protections(target, cause)));
    return dead;
  }
}
