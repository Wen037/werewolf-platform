import { isDayUsable, isDuskListener, isExileListener, type Seat } from '../contract/index.ts';
import type { Deaths, Elections, Exits, Flow, Judge, MatchBase } from './ports.ts';
import { emptyNight } from './night-resolver.ts';

type Needs = Pick<MatchBase, 's' | 'content' | 'context' | 'at' | 'present' | 'can' | 'muted' | 'skillsOf' | 'listeners' | 'log' | 'go'> & {
  judge: Pick<Judge, 'winners'>; deaths: Pick<Deaths, 'strike'>; election: Pick<Elections, 'open'>; exits: Exits;
};

/** 一个昼夜的主线：入夜、天亮、放逐、结束 */
export class DayFlow implements Flow {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }

  /** 今天投过票，板子上又有角色能在这时用技能，就先等一等。只看大家都知道的事，所以不透露那个人还在不在。 */
  dusk() {
    const { s, content } = this.m;
    // 有人只留到现在：让他们出局，处理完再回到这里
    const leaving = this.m.listeners(isDuskListener).flatMap((x) => x.skill.onDusk(this.m.context, x.seat));
    if (leaving.length) return this.m.exits.leave(leaving, 'night');
    const voted = s.log.some((e) => e.type === 'exileVote' && e.day === s.round);
    const dealt = s.players.flatMap((p) => [...p.lost, ...p.cards]);
    const usable = dealt.some((c) => content.roles[c.role].skills.some((k) => isDayUsable(k) && k.windows.includes('dusk')));
    if (voted && usable) this.m.go({ kind: 'dusk' });
    else this.startNight();
  }

  startNight() {
    const { s } = this.m;
    s.round += 1;
    s.night = emptyNight();
    s.announced = false;
    s.verdict = null;
    this.m.go({ kind: 'night', step: 0 });
  }

  dawn() {
    const { s } = this.m;
    s.exiledToday = null;
    // 第一夜就分出胜负也照常竞选，公布死讯时才宣布结果；第二夜起直接公布并结束
    if (s.winner && s.round > 1) return this.m.exits.announce('speech');
    if (s.election.status === 'pending') return this.m.go({ kind: 'signup', answers: {} });
    if (s.election.status === 'suspended') {
      s.election.candidates = s.election.candidates.filter((x) => !this.m.at(x).out);
      return this.m.election.open();
    }
    this.m.exits.announce('speech');
  }

  /** 放逐投票。返回后如果没有人能投，由阶段立即计票。 */
  openExile(round: 1 | 2, candidates: Seat[]) {
    // 第二轮里平票的人自己不能投
    const voters = this.m.present().filter((x) => this.m.can(x, 'vote') && !this.m.muted(x) && (round === 1 || !candidates.includes(x)));
    if (voters.length === 0) return this.noExile({ round, votes: {}, rows: [] });
    this.m.go({ kind: 'exileVote', round, candidates, voters, votes: {} });
  }
  private noExile(vote: Record<string, unknown>) {
    this.m.go({ kind: 'speech' });
    this.m.log(true, 'exileVote', vote);
    this.m.log(true, 'noExile');
    this.dusk();
  }

  /** instead：平票时替别人出局 */
  exile(seat: Seat, instead = false) {
    const { m } = this;
    const { s } = m;
    if (m.skillsOf(seat).filter(isExileListener).some((k) => k.onExile(m.context, seat))) {
      if (s.sheriff !== seat || m.can(seat, 'badge')) return this.dusk();
      // 留在场上但不能再当警长：交出警徽再入夜
      return m.go({ kind: 'skills', entries: [{ seat, skills: [], blocked: [], hasBadge: true, known: true }], then: 'night' });
    }
    const cause = instead ? 'instead' : 'exile';
    const guarded = m.context.isProtected(seat, cause);
    const dead = m.deaths.strike(seat, cause);
    if (!dead.length) {
      if (guarded) m.log(true, 'noExile');
      return this.dusk();
    }
    s.exiledToday = seat;
    m.log(true, 'exiled', { seat, ...(instead ? { instead } : {}) });
    this.followed(dead);
    m.exits.leave(dead, 'night');
  }
  /** 公布跟着出局的人 */
  followed(dead: Seat[]) {
    if (dead.length > 1) this.m.log(true, 'followed', { seats: dead.slice(1) });
  }

  end() {
    const { s } = this.m;
    this.m.go({ kind: 'ended' });
    s.winners = this.m.judge.winners();
    this.m.log(true, 'gameOver', { winner: s.winner, winners: s.winners });
  }
}
