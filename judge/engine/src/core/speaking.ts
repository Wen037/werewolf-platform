import { need, type GameState, type Seat, type SpeakingPick } from '../contract/index.ts';
import { nextRandom } from './random.ts';
import type { MatchBase, Speaking } from './ports.ts';

type Needs = Pick<MatchBase, 's' | 'at' | 'present' | 'muted' | 'log'>;

/**
 * 发言顺序：上警发言，以及没有警长的白天，随机从一人开始，方向也随机；有警长时由警长选方向，自己最后发言。
 * 规则 speakingFrom 是 dead，昨晚又刚好一人出局时，从死者旁边开始；没有警长就随机一边。
 */
export class SpeakingService implements Speaking {
  private readonly m: Needs;
  /** 指定的结果，测试和重放用；不写就随机 */
  pick?: SpeakingPick;
  constructor(m: Needs) {
    this.m = m;
  }

  campaign(candidates: Seat[]) {
    this.roll('campaign', candidates);
  }

  /** 进入白天发言。一天只定一次，被打断后继续原来的顺序。 */
  day() {
    const { s } = this.m;
    if (s.speaking?.for === 'speech' && s.speaking.day === s.round) return;
    const dead = this.onlyDead();
    if (s.sheriff === null && dead === undefined) return this.roll('speech', this.m.present().filter((x) => !this.m.muted(x)));
    // 先随机定一边，警长没选就按这个；警长违规离场就不能再选
    this.beside(this.pick?.clockwise ?? this.dice(2) === 0, s.sheriff === null || this.m.at(s.sheriff).absent ? null : s.sheriff, dead);
  }

  /** 警长选从哪一边开始，一天一次 */
  choose(seat: Seat, clockwise: boolean) {
    const { speaking } = this.m.s;
    need(speaking?.chosenBy === seat, 'notNow');
    this.beside(clockwise, null, speaking!.dead);
  }

  private beside(clockwise: boolean, chosenBy: Seat | null, dead?: Seat) {
    this.set({ for: 'speech', order: this.orderBeside(clockwise, dead), clockwise, chosenBy, ...(dead !== undefined && { dead }) });
  }

  /** 从死者（没有就是警长）的邻座开始，警长最后发言 */
  orderBeside(clockwise: boolean, dead?: Seat): Seat[] {
    const { sheriff } = this.m.s;
    const from = dead ?? sheriff!;
    const rest = circle([...new Set([...this.m.present(), from])], from, clockwise).filter((x) => x !== from && x !== sheriff);
    return [...rest, ...(sheriff === null ? [] : [sheriff])].filter((x) => !this.m.muted(x));
  }

  /** 按规则从死者旁边开始时，昨晚唯一出局的人。白天才被带走的人不算，还没公布的也不算。 */
  private onlyDead(): Seat | undefined {
    const { rules, players, round } = this.m.s;
    if (rules.speakingFrom !== 'dead') return undefined;
    const dead = players.filter((p) => p.out && p.left?.night && p.left.round === round);
    return dead.length === 1 ? dead[0].seat : undefined;
  }

  private roll(kind: 'campaign' | 'speech', seats: Seat[]) {
    const random = { first: seats[this.dice(seats.length)], clockwise: this.dice(2) === 0 };
    const { first, clockwise } = this.pick && seats.includes(this.pick.first) ? this.pick : random;
    this.set({ for: kind, order: circle(seats, first, clockwise), clockwise, chosenBy: null });
  }

  /** 用单独的随机序列，不影响狼刀等随机结果 */
  private dice(max: number): number {
    const seeded = { seed: this.m.s.speakingSeed };
    const x = nextRandom(seeded, max);
    this.m.s.speakingSeed = seeded.seed;
    return x;
  }

  private set(x: Omit<NonNullable<GameState['speaking']>, 'day'>) {
    this.m.s.speaking = { ...x, day: this.m.s.round };
    this.m.log(true, 'speakingOrder', { for: x.for, order: x.order, clockwise: x.clockwise });
  }
}

/** 从 first 开始绕一圈。顺时针就是号码从小到大。 */
function circle(seats: Seat[], first: Seat, clockwise: boolean): Seat[] {
  const line = [...seats].sort((a, b) => (clockwise ? a - b : b - a));
  const at = line.indexOf(first);
  return [...line.slice(at), ...line.slice(0, at)];
}
