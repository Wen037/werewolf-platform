import { isDayUsable, isDuskListener, isExileListener, isNightfallListener, isTalkEndListener, isTieListener, type Seat, type Window } from '../contract/index.ts';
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
    const { s } = this.m;
    // 有人只留到现在：让他们出局，处理完再回到这里
    const leaving = this.m.listeners(isDuskListener).flatMap((x) => x.skill.onDusk(this.m.context, x.seat));
    if (leaving.length) return this.m.exits.leave(leaving, 'night');
    const voted = s.log.some((e) => e.type === 'exileVote' && e.day === s.round);
    if (voted && this.dealt('dusk')) this.m.go({ kind: 'dusk' });
    else this.startNight();
  }

  /** 板子上有没有角色能在这时用技能 */
  private dealt(window: Window): boolean {
    const cards = this.m.s.players.flatMap((p) => [...p.lost, ...p.cards]);
    return cards.some((c) => this.m.content.roles[c.role].skills.some((k) => isDayUsable(k) && k.windows.includes(window)));
  }

  startNight() {
    const { s } = this.m;
    s.round += 1;
    s.night = emptyNight();
    s.announced = false;
    s.withheld = false;
    s.verdict = null;
    this.nightfall();
  }
  nightfall() {
    this.m.go({ kind: 'night', step: 0 });
    for (const { seat, skill } of this.m.listeners(isNightfallListener)) skill.onNightfall(this.m.context, seat);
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

  /** 发言完：由一个人代替大家指定，或者投票 */
  vote() {
    const { s } = this.m;
    // 有人只留到发言完：让他们出局，处理完再回到这里
    const leaving = this.m.listeners(isTalkEndListener).flatMap((x) => x.skill.onTalkEnd(this.m.context, x.seat));
    if (leaving.length) return this.m.exits.leave(leaving, 'vote');
    if (s.verdict && !this.m.at(s.verdict.seat).out) this.m.go({ kind: 'verdict', ...s.verdict });
    else this.openExile(1, this.m.present().filter((x) => this.m.can(x, 'beVoted')));
  }

  /** 放逐投票。返回后如果没有人能投，由阶段立即计票。 */
  openExile(round: 1 | 2, candidates: Seat[], again = false) {
    // 第二轮里平票的人自己不能投
    const voters = this.m.present().filter((x) => this.m.can(x, 'vote') && !this.m.muted(x) && (round === 1 || !candidates.includes(x)));
    if (voters.length === 0) return this.noExile({ round, votes: {}, rows: [] });
    this.m.go({ kind: 'exileVote', round, candidates, voters, votes: {}, ...(again && { again: true as const }) });
  }
  /** 重投：退回到投票之前，今天不能再退 */
  voteAgain() {
    this.openExile(1, this.m.present().filter((x) => this.m.can(x, 'beVoted')), true);
  }
  /** 票数出来了。当天第一次投票，板子上又有角色能退回重投，就先等一等。 */
  counted(top: Seat[], round: 1 | 2, again = false) {
    if (round === 1 && !again && this.dealt('revote')) this.m.go({ kind: 'revote', top });
    else this.decide(top, round);
  }
  /** 投票的结果生效 */
  decide(top: Seat[], round: 1 | 2) {
    const { m } = this;
    if (top.length > 1 && round === 1) return m.go({ kind: 'exilePk', tied: top });
    if (top.length === 1) return this.exile(top[0]);
    const stand = top.length > 1 ? m.listeners(isTieListener).find((x) => x.skill.onTie(m.context, x.seat)) : undefined;
    if (stand) return this.exile(stand.seat, true);
    m.log(true, 'noExile');
    this.dusk();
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
