import { isElectionBreakListener, isNewsListener, type CauseId, type ExitEntry, type Player, type Seat, type Then } from '../contract/index.ts';
import type { Deaths, Elections, Exits, Flow, MatchBase, Speaking } from './ports.ts';

type Needs = Pick<MatchBase, 's' | 'content' | 'context' | 'at' | 'cause' | 'skillsOf' | 'listeners' | 'exitState' | 'log' | 'go'> & {
  deaths: Pick<Deaths, 'strike'>; election: Pick<Elections, 'interruptedBy'>; flow: Flow; speaking: Pick<Speaking, 'day'>;
};

/** 公布出局，并排出要发动出局技能、交警徽的人 */
export class ExitService implements Exits {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }

  /** 公布昨夜死讯。夜里产生的胜负在这里宣布。 */
  announce(then: Then, alsoOut: Seat[] = []) {
    const { s } = this.m;
    // 昨夜的结果还压着：先发言，什么都不公布
    if (s.withheld) return this.resume('speech');
    this.m.go({ kind: 'speech' });
    const dead = s.unannounced;
    const first = !s.announced;
    const { quietNights = 0 } = s;
    // 连续平安夜能赢的板子，报出是第几个
    const inRow = quietNights > 1 && s.wins.some((id) => this.m.content.wins[id].atNightEnd);
    if (first) this.m.log(true, 'nightDeaths', { seats: dead, ...(inRow && { inRow: quietNights }) });
    s.announced = true;
    s.unannounced = [];
    if (first) this.news(dead);
    this.leave([...alsoOut, ...dead], then, dead.filter((x) => !alsoOut.includes(x)));
  }

  private news(dead: Seat[]) {
    for (const { seat, out } of this.m.s.players) {
      if (!out) for (const k of this.m.skillsOf(seat).filter(isNewsListener)) k.onNews(this.m.context, seat, dead.includes(seat));
    }
  }

  /** 让这些人正式出局：先看胜负，没有结束才轮到出局技能和警徽。atNight 是其中夜里出局的人。 */
  leave(seats: Seat[], then: Then, atNight: Seat[] = []) {
    seats = [...new Set(seats)];
    this.show(seats, atNight);
    if (this.m.s.winner) return this.m.flow.end();
    if (seats.length) this.m.go({ kind: 'skills', entries: seats.map((x) => this.entry(x, atNight.includes(x))), then });
    else this.resume(then);
  }

  /** 公布谁出局、谁只是掉了一张牌 */
  show(seats: Seat[], atNight: Seat[] = []) {
    for (const x of seats) {
      const p = this.m.at(x);
      this.settle(p, atNight.includes(x));
      if (p.alive) this.m.log(true, 'cardLost', { seat: x, left: p.cards.length });
    }
  }

  /** 出局只在这里成立，所以谁在什么时候出局，只记这一处。在公开记录写好之后叫。 */
  private settle(p: Player, night = false) {
    p.out = !p.alive;
    if (p.out) p.left ??= { order: this.m.s.players.filter((x) => x.left).length, at: this.m.s.log.length, round: this.m.s.round, night };
  }

  resume(then: Then) {
    if (then === 'night') this.m.flow.dusk();
    else if (then === 'vote') this.m.flow.vote();
    else {
      this.m.go({ kind: 'speech' });
      this.m.speaking.day();
    }
  }

  entry(seat: Seat, atNight = false): ExitEntry {
    const { m } = this;
    const p = m.at(seat);
    // 先前掉的牌留下的，加上现在这张牌的；只掉了一张牌的警长也要处理警徽，可以移交给自己
    const states = p.lost.map((x) => x.exit);
    for (const x of p.lost) x.exit = { skills: [], blocked: [] };
    if (!p.alive) states.push(m.exitState(seat, atNight));
    return { seat, skills: states.flatMap((x) => x.skills), blocked: states.flatMap((x) => x.blocked), hasBadge: this.mustPassBadge(seat) };
  }

  /** 要不要等本人移交警徽。违规离场的人不等：还活着就留着，出局就算撕掉。 */
  private mustPassBadge(seat: Seat): boolean {
    const { s } = this.m;
    const { absent, alive } = this.m.at(seat);
    if (s.sheriff !== seat || !absent) return s.sheriff === seat;
    if (!alive) {
      s.sheriff = null;
      s.badgeLost = true;
      this.m.log(true, 'badgeTorn', { by: seat, target: null });
    }
    return false;
  }

  /** seat 出局并打断白天：先公布昨夜死讯，再入夜，当天不再发言和投票。takes 是同时带走的人。 */
  interrupt(seat: Seat, action: string, cause: CauseId, during: 'election' | 'talk', takes?: { seat: Seat; cause: CauseId; log: string }) {
    const { s, deaths } = this.m;
    const p = this.m.at(seat);
    // 夜里已死、死讯未公布的人也能打断：死讯照样公布，出局改按这次的死因算
    const atNight = s.unannounced.includes(seat);
    const unable = p.causes.some((c) => this.m.cause(c).noExitSkill);
    const blocked = unable || (takes && this.m.context.isProtected(takes.seat, takes.cause));
    // 先结算被带走的人，再到本人
    const taken = takes && !unable ? deaths.strike(takes.seat, takes.cause, [seat]) : [];
    p.causes = [];
    const fallen = p.alive ? deaths.strike(seat, cause) : [];
    if (!p.alive && !p.causes.length) p.causes.push(cause);
    if (takes && !blocked) this.m.context.reveal(seat);
    this.m.log(true, action, { seat });
    this.settle(p);
    if (takes && !blocked) this.m.log(true, takes.log, { by: seat, target: takes.seat });
    const followers = [...taken, ...fallen].filter((x) => x !== seat && x !== takes?.seat);
    if (followers.length) this.m.log(true, 'followed', { seats: followers });
    const mine = !p.alive || fallen.includes(seat) ? [seat] : [];
    if (during === 'election') {
      const out = [...mine, ...taken, ...fallen, ...(takes && !this.m.at(takes.seat).alive ? [takes.seat] : [])];
      this.m.election.interruptedBy(out, s.phase.kind === 'signup' ? s.phase.answers : undefined);
      // 打断的人先结算：游戏已经结束，就不再有人出局
      const late = s.winner ? [] : this.m.listeners(isElectionBreakListener).flatMap((x) => x.skill.onElectionBreak(this.m.context, x.seat));
      s.unannounced = [...new Set([...s.unannounced, ...late])].sort((x, y) => x - y);
    }
    this.announce('night', [...mine, ...taken, ...fallen]);
    // 大家都知道打断的人不能发动技能，不用问。夜里还掉过一张牌的人例外，那张牌也许能发动；因为这个死因得到技能的人也要问。
    if ((atNight && p.lost.length) || this.m.cause(cause).gives) return;
    for (const e of s.phase.kind === 'skills' ? s.phase.entries : []) if (e.seat === seat) e.known = true;
  }
}
