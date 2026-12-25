import {
  actionOf, isDayUsable, need, type DayUsable, type FlowAction, type PhaseData, type Seat, type Skill, type SkillAction, type Window,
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

  /** 这个人现在还能不能用白天的技能 */
  protected present(m: Match, seat: Seat): boolean {
    return !m.at(seat).out;
  }

  /** 本人现在能用的白天技能 */
  usable(m: Match, seat: Seat): (Skill & DayUsable)[] {
    if (!this.window || !this.present(m, seat)) return [];
    return m.skillsOf(seat).filter(isDayUsable)
      .filter((k) => k.windows.includes(this.window!) && !k.dayRefusal(m.context, seat) && !(k.breaksDay && m.s.verdict))
      .filter((k) => !k.needsTarget || this.targets(m, seat, k).length > 0);
  }
  /** 这个技能现在能选谁 */
  targets(m: Match, seat: Seat, k: DayUsable): Seat[] {
    return m.present().filter((x) => (k.self || x !== seat) && !k.refusesTarget(m.context, seat, x));
  }

  /** 用技能，默认按白天技能处理 */
  onSkill(m: Match, ph: DataOf<K>, a: SkillAction): void {
    const skill = !this.present(m, a.seat) ? undefined : m.skillsOf(a.seat).filter(isDayUsable).find((k) => actionOf(k) === a.type);
    need(skill, 'noSkill');
    need(this.window && skill.windows.includes(this.window), 'notNow');
    const code = skill.dayRefusal(m.context, a.seat);
    if (code) need(false, code);
    const target = skill.needsTarget ? a.target ?? null : a.seat;
    need(target !== null && (!skill.needsTarget || (m.at(target) && !m.at(target).out && (skill.self || target !== a.seat))), 'badTarget');
    const refused = skill.needsTarget ? skill.refusesTarget(m.context, a.seat, target) : null;
    if (refused) need(false, refused);

    if (m.s.withheld && skill.settlesFirst) {
      need(!(skill.breaksDay && m.s.verdict), 'noInterruptToday');
      return m.go({ kind: 'rescue', pending: { type: a.type, seat: a.seat, target }, from: ph });
    }

    const result = skill.useByDay(m.context, a.seat, target);
    m.context.record(a.seat, skill.id, skill.needsTarget ? [{ seat: target, named: target }] : []);
    if ('stays' in result) return;
    if ('rewinds' in result) {
      m.s.log.findLast((e) => e.type === 'exileVote')!.undone = true;
      m.go({ kind: 'plea', seat: a.seat });
    } else if ('verdict' in result) m.s.verdict = { seat: a.seat, skill: result.verdict };
    else if ('interrupt' in result) {
      need(!m.s.verdict, 'noInterruptToday');
      m.exits.interrupt(result.seat ?? a.seat, result.log ?? a.type, result.interrupt, this.window === 'election' ? 'election' : 'talk', result.takes);
    } else if (m.s.announced) m.exits.leave(result.out, result.then);
    // 刚结算完昨夜，还没有公布
    else m.exits.announce(result.then, result.out);
  }
}
