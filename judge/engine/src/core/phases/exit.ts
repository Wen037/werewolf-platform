import { actionOf, isExitUsable, need, type ExitEntry, type Seat, type SkillAction } from '../../contract/index.ts';
import type { Match } from '../match.ts';
import { Phase, type DataOf, type PlayerFlow } from './phase.ts';

/** 出局技能和交警徽。每次有人出局都会进入，不论他有没有技能。 */
export class ExitSkillsPhase extends Phase<'skills'> {
  readonly kind = 'skills';

  override onSkill(m: Match, ph: DataOf<'skills'>, a: SkillAction) {
    // 一个人掉两张牌时会有两条
    const of = (e: ExitEntry) => e.skills.map((id) => m.skill(id)).find((k) => actionOf(k) === a.type);
    const e = ph.entries.find((x) => x.seat === a.seat && of(x));
    const skill = e && of(e);
    need(e && skill && isExitUsable(skill), 'noSkill');
    const target = a.target ?? null;
    need(target === null || (target !== a.seat && m.at(target) && !m.at(target).out), 'badTarget');
    e.skills.splice(e.skills.indexOf(skill.id), 1);
    if (target === null) return;
    m.log(true, a.type, { by: a.seat, target });
    const dead = skill.useOnExit(m.context, a.seat, target);
    m.context.record(a.seat, skill.id, [{ seat: target, named: target }]);
    m.exits.show(dead);
    if (m.s.winner) return m.flow.end();
    ph.entries.push(...dead.map((x) => m.exits.entry(x)));
  }

  override onFlow(m: Match, ph: DataOf<'skills'>, a: PlayerFlow) {
    need(a.type === 'badge', 'notNow');
    this.passBadge(m, ph, a.seat, a.target);
  }
  private passBadge(m: Match, ph: DataOf<'skills'>, seat: Seat, target: Seat | null) {
    const mine = ph.entries.filter((x) => x.seat === seat && x.hasBadge);
    need(mine.length > 0, 'noBadge');
    need(target === null || (m.at(target) && !m.at(target).out && m.can(target, 'badge')), 'badTarget');
    for (const e of mine) e.hasBadge = false;
    m.s.sheriff = target;
    if (target === null) m.s.badgeLost = true;
    m.log(true, target === null ? 'badgeTorn' : 'badgePassed', { by: seat, target });
  }

  /** 没发动算放弃，没处理的警徽算撕掉 */
  onTimeout(m: Match, ph: DataOf<'skills'>) {
    const holder = ph.entries.find((e) => e.hasBadge);
    if (holder) this.passBadge(m, ph, holder.seat, null);
    m.exits.resume(ph.then);
  }
}
