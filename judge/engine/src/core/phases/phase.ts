import {
  actionOf, isDayUsable, need, type FlowAction, type PhaseData, type SkillAction, type Window,
} from '../../contract/index.ts';
import type { Match } from '../match.ts';

export type PlayerFlow = Exclude<FlowAction, { type: 'next' }>;
type Kind = PhaseData['kind'];
export type DataOf<K extends Kind> = Extract<PhaseData, { kind: K }>;

/** 一个阶段：收到操作做什么，时间到去哪里。阶段对象不存数据，数据在 GameState.phase。 */
export abstract class Phase<K extends Kind = Kind> {
  abstract readonly kind: K;
  /** 这个阶段能用哪一类白天技能 */
  readonly window: Window | null = null;

  abstract onTimeout(m: Match, ph: DataOf<K>): void;

  /** 投票、退水等流程操作，默认不接受 */
  onFlow(_m: Match, _ph: DataOf<K>, _a: PlayerFlow): void {
    need(false, 'notNow');
  }

  /** 用技能，默认按白天技能处理 */
  onSkill(m: Match, _ph: DataOf<K>, a: SkillAction): void {
    const skill = m.at(a.seat).out ? undefined : m.skillsOf(a.seat).filter(isDayUsable).find((k) => actionOf(k) === a.type);
    need(skill, 'noSkill');
    need(this.window && skill.windows.includes(this.window), 'notNow');
    const code = skill.dayRefusal(m.context, a.seat);
    if (code) need(false, code);
    const target = skill.needsTarget ? a.target ?? null : a.seat;
    need(target !== null && m.at(target) && !m.at(target).out && (!skill.needsTarget || target !== a.seat), 'badTarget');

    const result = skill.useByDay(m.context, a.seat, target);
    m.context.record(a.seat, skill.id, skill.needsTarget ? [{ seat: target, named: target }] : []);
    if ('verdict' in result) m.s.verdict = { seat: a.seat, skill: result.verdict };
    else if ('interrupt' in result) {
      need(!m.s.verdict, 'noInterruptToday');
      m.exits.interrupt(a.seat, a.type, result.interrupt, this.window === 'election' ? 'election' : 'talk');
    } else m.exits.leave(result.out, result.then);
  }
}
