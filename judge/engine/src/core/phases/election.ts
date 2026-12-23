import { need } from '../../contract/index.ts';
import type { Match } from '../match.ts';
import { castVote } from './ballot.ts';
import { Phase, type DataOf, type PlayerFlow } from './phase.ts';

/** 上警报名 */
export class SignupPhase extends Phase<'signup'> {
  readonly kind = 'signup';
  override readonly window = 'election';
  override onFlow(m: Match, ph: DataOf<'signup'>, a: PlayerFlow) {
    need(a.type === 'signup' && !m.at(a.seat).out, 'notNow');
    ph.answers[a.seat] = a.join;
  }
  onTimeout(m: Match, ph: DataOf<'signup'>) {
    m.election.closeSignup(ph.answers);
    m.election.open();
  }
}

/** 警上发言，可以退水 */
export class CampaignPhase extends Phase<'campaign'> {
  readonly kind = 'campaign';
  override readonly window = 'election';
  override onFlow(m: Match, _ph: DataOf<'campaign'>, a: PlayerFlow) {
    need(a.type === 'withdraw', 'notNow');
    need(m.s.election.candidates.includes(a.seat), 'notCandidate');
    m.election.withdraw(a.seat);
  }
  onTimeout(m: Match) {
    m.go({ kind: 'sheriffVote', votes: {} });
  }
}

/** 警长投票 */
export class SheriffVotePhase extends Phase<'sheriffVote'> {
  readonly kind = 'sheriffVote';
  override readonly window = 'election';
  override onFlow(m: Match, ph: DataOf<'sheriffVote'>, a: PlayerFlow) {
    need(a.type === 'vote', 'notNow');
    if (castVote(ph.votes, m.election.voters(), m.s.election.candidates, a.seat, a.target)) this.onTimeout(m, ph);
  }
  onTimeout(m: Match, ph: DataOf<'sheriffVote'>) {
    m.election.count(ph.votes);
  }
}
