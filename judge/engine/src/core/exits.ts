import type { CauseId, ExitEntry, Seat } from '../contract/index.ts';
import type { Deaths, Elections, Exits, Flow, MatchBase, Speaking, Then } from './ports.ts';

type Needs = Pick<MatchBase, 's' | 'context' | 'at' | 'exitState' | 'log' | 'go'> & {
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
    this.m.go({ kind: 'speech' });
    const dead = s.unannounced;
    if (!s.announced) this.m.log(true, 'nightDeaths', { seats: dead });
    s.announced = true;
    s.unannounced = [];
    this.leave([...alsoOut, ...dead], then, dead.filter((x) => !alsoOut.includes(x)));
  }

  /** 让这些人正式出局：先看胜负，没有结束才轮到出局技能和警徽。atNight 是其中夜里出局的人。 */
  leave(seats: Seat[], then: Then, atNight: Seat[] = []) {
    seats = [...new Set(seats)];
    this.show(seats);
    if (this.m.s.winner) return this.m.flow.end();
    if (seats.length) this.m.go({ kind: 'skills', entries: seats.map((x) => this.entry(x, atNight.includes(x))), then });
    else this.resume(then);
  }

  /** 公布谁出局、谁只是掉了一张牌 */
  show(seats: Seat[]) {
    for (const x of seats) {
      const p = this.m.at(x);
      p.out = !p.alive;
      if (p.alive) this.m.log(true, 'cardLost', { seat: x, left: p.cards.length });
    }
  }

  resume(then: Then) {
    if (then === 'night') this.m.flow.startNight();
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

  /** 本人出局并打断白天：先公布昨夜死讯，再入夜，当天不再发言和投票 */
  interrupt(seat: Seat, action: string, cause: CauseId, during: 'election' | 'talk') {
    const { s } = this.m;
    const p = this.m.at(seat);
    // 夜里已死、死讯未公布的人也能打断：死讯照样公布，出局改按这次的死因算
    const atNight = s.unannounced.includes(seat);
    p.causes = [];
    const followers = p.alive ? this.m.deaths.strike(seat, cause).filter((x) => x !== seat) : [];
    if (!p.alive && !p.causes.length) p.causes.push(cause);
    p.out = !p.alive;
    this.m.log(true, action, { seat });
    if (during === 'election') this.m.election.interruptedBy(seat, s.phase.kind === 'signup' ? s.phase.answers : undefined);
    this.announce('night', [seat, ...followers]);
    // 大家都知道打断的人不能发动技能，不用问。夜里还掉过一张牌的人例外，那张牌也许能发动。
    if (atNight && p.lost.length) return;
    for (const e of s.phase.kind === 'skills' ? s.phase.entries : []) if (e.seat === seat) e.known = true;
  }
}
