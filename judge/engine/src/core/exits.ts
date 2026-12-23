import { isExitUsable, type CauseId, type ExitEntry, type Seat } from '../contract/index.ts';
import type { Deaths, Elections, Exits, Flow, MatchBase, Speaking, Then } from './ports.ts';

type Needs = Pick<MatchBase, 's' | 'context' | 'at' | 'skillsOf' | 'cause' | 'log' | 'go'> & {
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
    this.leave([...alsoOut, ...dead], then, dead);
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
    // 先前掉的牌留下的出局技能，加上现在这张牌的
    const earlier = p.lost.flatMap((x) => x.exit.splice(0));
    const hasBadge = this.mustPassBadge(seat);
    // 只掉了一张牌的警长也要处理警徽，可以移交给自己
    if (p.alive) return { seat, skills: earlier, hasBadge };
    // 死因不许发动，或者夜里出局时技能正被封着
    const silenced = p.causes.some((c) => m.cause(c).noExitSkill) || (atNight && m.context.isSealed(seat));
    const skills = silenced ? [] : m.skillsOf(seat).filter(isExitUsable).map((k) => k.id);
    return { seat, skills: [...earlier, ...skills], hasBadge };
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
    // 夜里已死、死讯未公布的人也能打断，出局改按这次的死因算
    if (!p.alive) s.unannounced = s.unannounced.filter((x) => x !== seat);
    p.causes = [];
    const followers = p.alive ? this.m.deaths.strike(seat, cause).filter((x) => x !== seat) : [];
    if (!p.alive && !p.causes.length) p.causes.push(cause);
    p.out = !p.alive;
    this.m.log(true, action, { seat });
    if (during === 'election') this.m.election.interruptedBy(seat, s.phase.kind === 'signup' ? s.phase.answers : undefined);
    this.announce('night', [seat, ...followers]);
  }
}
