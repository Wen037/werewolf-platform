import type { PhaseData } from '../../contract/index.ts';
import { ArrangePhase } from './arrange.ts';
import { CampaignPhase, SheriffVotePhase, SignupPhase } from './election.ts';
import { ExitSkillsPhase } from './exit.ts';
import { NightPhase } from './night.ts';
import type { Phase } from './phase.ts';
import { RescuePhase } from './rescue.ts';
import { DuskPhase, EndedPhase, ExilePkPhase, ExileVotePhase, PleaPhase, RevotePhase, SpeechPhase, VerdictPhase } from './speech.ts';

const phases: { [K in PhaseData['kind']]: Phase<K> } = {
  arrange: new ArrangePhase(),
  night: new NightPhase(),
  signup: new SignupPhase(),
  campaign: new CampaignPhase(),
  sheriffVote: new SheriffVotePhase(),
  skills: new ExitSkillsPhase(),
  speech: new SpeechPhase(),
  verdict: new VerdictPhase(),
  exileVote: new ExileVotePhase(),
  exilePk: new ExilePkPhase(),
  revote: new RevotePhase(),
  plea: new PleaPhase(),
  dusk: new DuskPhase(),
  rescue: new RescuePhase(),
  ended: new EndedPhase(),
};

/** 状态里记的阶段，对应哪个类 */
export const phaseOf = (ph: PhaseData) => phases[ph.kind] as Phase;
