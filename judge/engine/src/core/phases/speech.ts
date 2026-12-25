import { actionOf, isTieListener, isVerdictListener, isVerdictUsable, isVoteAdder, need, type SkillAction } from '../../contract/index.ts';
import type { Match } from '../match.ts';
import { castVote } from './ballot.ts';
import { Phase, type DataOf, type PlayerFlow } from './phase.ts';
import { VoteCounter } from '../votes.ts';

/** 白天发言 */
export class SpeechPhase extends Phase<'speech'> {
  readonly kind = 'speech';
  override readonly window = 'speech';
  override onFlow(m: Match, _ph: DataOf<'speech'>, a: PlayerFlow) {
    need(a.type === 'direction', 'notNow');
    m.speaking.choose(a.seat, a.clockwise);
  }
  onTimeout(m: Match) {
    const v = m.s.verdict;
    if (v && !m.at(v.seat).out) m.go({ kind: 'verdict', ...v });
    else m.flow.openExile(1, m.present().filter((x) => m.can(x, 'beVoted')));
  }
}

/** 代替放逐投票：由一个人指定一人出局，然后入夜 */
export class VerdictPhase extends Phase<'verdict'> {
  readonly kind = 'verdict';
  override onSkill(m: Match, ph: DataOf<'verdict'>, a: SkillAction) {
    const skill = m.skill(ph.skill);
    need(isVerdictUsable(skill) && a.seat === ph.seat && a.type === actionOf(skill), 'noSkill');
    const target = a.target ?? null;
    need(target !== null && target !== a.seat && m.at(target) && !m.at(target).out, 'badTarget');
    m.log(true, a.type, { by: a.seat, target });
    const dead = skill.useAsVerdict(m.context, a.seat, target);
    m.context.record(a.seat, skill.id, [{ seat: target, named: target }]);
    if (dead.length) for (const x of m.listeners(isVerdictListener)) x.skill.onVerdict(m.context, x.seat, target);
    else m.log(true, 'noExile');
    m.flow.followed(dead);
    m.exits.leave(dead, 'night');
  }
  /** 没有指定：没人出局，直接入夜。按板子的规则，这个人可以判违规离场。 */
  onTimeout(m: Match, ph: DataOf<'verdict'>) {
    if (m.s.rules.verdictTimeout === 'disqualify') {
      m.at(ph.seat).absent = true;
      m.log(true, 'disqualified', { seat: ph.seat });
    }
    m.log(true, 'noExile');
    m.flow.dusk();
  }
}

/** 放逐投票 */
export class ExileVotePhase extends Phase<'exileVote'> {
  readonly kind = 'exileVote';
  override onFlow(m: Match, ph: DataOf<'exileVote'>, a: PlayerFlow) {
    need(a.type === 'vote', 'notNow');
    if (castVote(ph.votes, ph.voters, ph.candidates, a.seat, a.target)) this.onTimeout(m, ph);
  }
  onTimeout(m: Match, ph: DataOf<'exileVote'>) {
    const extra = m.s.players.flatMap(({ seat }) => m.skillsOf(seat).filter(isVoteAdder).flatMap((k) => k.extraVotes(m.context, seat)));
    const { rows, top } = VoteCounter.tally(ph.candidates, ph.votes, (v) => (v === m.s.sheriff ? m.s.rules.sheriffVotes : 1), extra);
    m.log(true, 'exileVote', { round: ph.round, votes: VoteCounter.fill(ph.voters, ph.votes), rows });
    if (top.length > 1 && ph.round === 1) return m.go({ kind: 'exilePk', tied: top });
    if (top.length === 1) return m.flow.exile(top[0]);
    const stand = top.length > 1 ? m.listeners(isTieListener).find((x) => x.skill.onTie(m.context, x.seat)) : undefined;
    if (stand) return m.flow.exile(stand.seat, true);
    m.log(true, 'noExile');
    m.flow.dusk();
  }
}

/** 平票的人发言，之后第二轮投票 */
export class ExilePkPhase extends Phase<'exilePk'> {
  readonly kind = 'exilePk';
  override readonly window = 'pk';
  onTimeout(m: Match, ph: DataOf<'exilePk'>) {
    m.flow.openExile(2, ph.tied);
  }
}

/** 入夜之前：今天被放逐的人也还能用技能 */
export class DuskPhase extends Phase<'dusk'> {
  readonly kind = 'dusk';
  override readonly window = 'dusk';
  protected override present(m: Match, seat: number) {
    return super.present(m, seat) || m.s.exiledToday === seat;
  }
  onTimeout(m: Match) {
    m.flow.startNight();
  }
}

/** 结束后不再接受任何操作 */
export class EndedPhase extends Phase<'ended'> {
  readonly kind = 'ended';
  onTimeout() {
    need(false, 'gameOver');
  }
}
