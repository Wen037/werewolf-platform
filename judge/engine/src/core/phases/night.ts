import { actionOf, OPEN_EYES, isNightUsable, isTargetedListener, isTeamUsable, isWithholder, need, type NightUsable, type Seat, type SkillAction, type StepId } from '../../contract/index.ts';
import type { Match } from '../match.ts';
import { Phase, type DataOf } from './phase.ts';

/** 夜里：一步一步轮流行动，最后统一结算 */
export class NightPhase extends Phase<'night'> {
  readonly kind = 'night';

  override onSkill(m: Match, ph: DataOf<'night'>, a: SkillAction) {
    const me = a.seat;
    const step = m.s.steps[ph.step];
    if (m.s.rules.guessRoles && a.type === OPEN_EYES) return this.openEyes(m, me, step);
    const mine = m.at(me).alive ? m.skillsAt(me, step) : [];
    need(mine.length > 0, 'notYourTurn');
    const same = mine.filter((k) => (isNightUsable(k) || isTeamUsable(k)) && actionOf(k) === a.type);
    need(same.length > 0, 'noSkill');
    // 同名技能有两个（例如自带一次查验，又收到一次）就依次使用
    const skill = same.find((k) => m.context.usage(me, k.id).lastRound !== m.s.round);
    need(skill, 'alreadyDone');

    if (isTeamUsable(skill)) {
      const no = skill.teamRefusal(m.context, this.team(m, step, skill.id));
      if (no) need(false, no);
      const target = a.target ?? null;
      if (target !== null) {
        need(m.at(target)?.alive, 'badTarget');
        const refused = skill.refusesTarget(m.context, target);
        if (refused) need(false, refused);
      }
      (m.s.night.teamVotes[skill.id] ??= {})[me] = target; // 时间到之前可以改
      return;
    }
    if (!isNightUsable(skill)) return;
    skill.perform(m.context, me, a.targets ?? (a.target == null ? [] : [a.target]), a.choice);
    for (const x of m.context.usage(me, skill.id).hit) {
      for (const k of m.skillsOf(x).filter(isTargetedListener)) k.onTargeted(m.context, x, skill.id, me);
    }
  }

  /** 谍影重重：觉得自己是这一步的身份。对了马上有技能；错了马上算出局，天亮才公布，当晚别人照样能选他。 */
  private openEyes(m: Match, me: Seat, step: StepId) {
    const p = m.at(me);
    need(m.asksToOpen(step), 'notYourTurn');
    need(p.alive && !p.opened, 'alreadyDone');
    const right = m.guessSteps(me).includes(step);
    p.opened = { step, right };
    m.log(false, OPEN_EYES, { by: me, choice: step, result: right });
    if (!right) m.context.attack('misjudged', me);
  }

  override onTimeout(m: Match, ph: DataOf<'night'>) {
    const step = m.s.steps[ph.step];
    this.useRequired(m, ph, step);
    this.settleTeams(m, step);
    if (ph.step + 1 < m.s.steps.length) return m.go({ kind: 'night', step: ph.step + 1 });
    m.night.close();
    if (m.listeners(isWithholder).some((x) => x.skill.withholds(m.context, x.seat))) m.s.withheld = true;
    else m.night.settleAll();
    m.flow.dawn();
  }

  private team(m: Match, step: StepId, skill: string) {
    return m.living().map((p) => p.seat).filter((x) => m.skillsAt(x, step).some((k) => k.id === skill));
  }

  /** 必须用的技能还没用：在能选的人里随机选；人数不够就用不了。违规离场的人也一样：可选的不发动，必须的随机。 */
  private useRequired(m: Match, ph: DataOf<'night'>, step: StepId) {
    for (const { seat } of m.living()) {
      const optionsOf = (skill: NightUsable) => m.living().map((p) => p.seat).filter((x) => !skill.refusesTarget(m.context, seat, x));
      const due = () => m.skillsAt(seat, step).filter(isNightUsable).find((k) =>
        k.mustUse(m.context, seat) && m.context.usage(seat, k.id).lastRound !== m.s.round && !k.refusal(m.context, seat) && optionsOf(k).length >= k.pick);
      // 每次重新找：用了一个技能，可能马上得到另一个必须用的
      for (let skill = due(); skill; skill = due()) {
        const options = optionsOf(skill);
        const targets = Array.from({ length: skill.pick }, () => options.splice(m.context.random(options.length), 1)[0]);
        const choices = skill.choicesFor(m.context, seat);
        const choice = choices.length ? choices[m.context.random(choices.length)] : undefined;
        this.onSkill(m, ph, { type: actionOf(skill), seat, targets, ...(choice === undefined ? {} : { choice }) });
      }
    }
  }

  /** 定下几个人一起决定的结果 */
  private settleTeams(m: Match, step: StepId) {
    const skills = new Set(m.living().flatMap((p) => m.skillsAt(p.seat, step)).filter(isTeamUsable));
    for (const skill of skills) {
      if (!skill.teamRefusal(m.context, this.team(m, step, skill.id))) skill.settle(m.context, m.s.night.teamVotes[skill.id] ?? {});
    }
  }
}
