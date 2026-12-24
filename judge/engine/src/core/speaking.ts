import { need, type GameState, type Seat, type SpeakingPick } from '../contract/index.ts';
import { nextRandom } from './random.ts';
import type { MatchBase, Speaking } from './ports.ts';

type Needs = Pick<MatchBase, 's' | 'at' | 'present' | 'muted' | 'log'>;

/** 发言顺序：上警发言，以及没有警长的白天，随机从一人开始，方向也随机；有警长时由警长选方向 */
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
    if (s.sheriff === null) this.roll('speech', this.m.present().filter((x) => !this.m.muted(x)));
    // 先随机定一边，警长没选就按这个；警长违规离场就不能再选
    else this.fromSheriff(s.sheriff, this.pick?.clockwise ?? this.dice(2) === 0, this.m.at(s.sheriff).absent ? null : s.sheriff);
  }

  /** 警长选从哪一边开始，一天一次 */
  choose(seat: Seat, clockwise: boolean) {
    need(this.m.s.speaking?.chosenBy === seat, 'notNow');
    this.fromSheriff(seat, clockwise, null);
  }

  /** 从警长的邻座开始，警长最后发言 */
  private fromSheriff(sheriff: Seat, clockwise: boolean, chosenBy: Seat | null) {
    this.set({ for: 'speech', order: this.after(sheriff, clockwise), clockwise, chosenBy });
  }

  after(sheriff: Seat, clockwise: boolean): Seat[] {
    const [, ...rest] = circle(this.m.present(), sheriff, clockwise);
    return [...rest, sheriff].filter((x) => !this.m.muted(x));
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
