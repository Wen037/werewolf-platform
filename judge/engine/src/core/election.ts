import type { Seat } from '../contract/index.ts';
import type { Elections, Exits, MatchBase, Speaking } from './ports.ts';
import { VoteCounter } from './votes.ts';

type Needs = Pick<MatchBase, 's' | 'at' | 'present' | 'log' | 'go'> & { exits: Pick<Exits, 'announce'>; speaking: Pick<Speaking, 'campaign'> };

/** 警长竞选：上警、退水、投票、吞警徽 */
export class ElectionService implements Elections {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }
  private get e() {
    return this.m.s.election;
  }

  /** 报名截止 */
  closeSignup(answers: Record<Seat, boolean>) {
    this.e.signedUp = this.m.present().filter((x) => answers[x]);
    this.e.candidates = [...this.e.signedUp];
    this.m.log(true, 'signup', { seats: this.e.signedUp });
  }
  /** 警上发言 */
  open() {
    this.e.status = 'running';
    this.m.go({ kind: 'campaign' });
    if (this.settled()) this.m.exits.announce('speech');
    else this.m.speaking.campaign(this.e.candidates);
  }
  withdraw(seat: Seat) {
    this.e.candidates = this.e.candidates.filter((x) => x !== seat);
    this.e.withdrawn.push(seat);
    this.m.log(true, 'withdraw', { seat });
    if (this.settled()) this.m.exits.announce('speech');
  }
  /** 只剩一人立即当选，没有人则警徽流失。返回竞选是否结束。 */
  private settled(): boolean {
    const { candidates } = this.e;
    if (candidates.length > 1) return false;
    if (candidates.length === 1) this.elect(candidates[0]);
    else this.loseBadge();
    return true;
  }
  private elect(seat: Seat) {
    this.e.status = 'done';
    this.m.s.sheriff = seat;
    this.m.log(true, 'sheriffElected', { seat });
  }
  private loseBadge() {
    this.e.status = 'done';
    this.m.s.sheriff = null;
    this.m.s.badgeLost = true;
    this.m.log(true, 'badgeLost');
  }

  /** 首轮只有没上警的人能投；平票再投时，除了平票的候选人都能投 */
  voters(): Seat[] {
    return this.m.present().filter((x) => !this.m.at(x).absent && !(this.e.round === 2 ? this.e.candidates : this.e.signedUp).includes(x));
  }
  count(votes: Record<Seat, Seat | null>) {
    const { rows, top } = VoteCounter.tally(this.e.candidates, votes);
    this.m.log(true, 'sheriffVote', { round: this.e.round, votes: VoteCounter.fill(this.voters(), votes), rows });
    if (top.length > 1 && this.e.round === 1) {
      this.e.round = 2;
      this.e.candidates = top;
      this.m.go({ kind: 'campaign' });
      return this.m.speaking.campaign(top);
    }
    if (top.length === 1) this.elect(top[0]);
    else this.loseBadge();
    this.m.exits.announce('speech');
  }

  /** 竞选中有人打断白天。answers 是报名阶段已经收到的回答。 */
  interruptedBy(seats: Seat[], answers?: Record<Seat, boolean>) {
    this.e.selfDestructs += 1;
    // 报名到此为止：已经上警的人就是候选人，没选的算不上警
    if (answers) this.closeSignup(answers);
    this.e.candidates = this.e.candidates.filter((x) => !seats.includes(x));
    if (this.e.selfDestructs >= this.m.s.rules.badgeLostAtSelfDestruct) this.loseBadge();
    else if (answers || !this.settled()) this.e.status = 'suspended'; // 第二天继续
  }
}
