import { NightSkill, TeamSkill, type GameContext, type GameView, type Seat } from '../../contract/index.ts';
import { mistTonight, wolfBewitched } from './marks.ts';

/** 狼队一起刀人：得刀多者被杀，相同则随机，空刀不算刀数。队里有人被恐惧，整队当晚不能刀。 */
export class PackKnife extends TeamSkill {
  readonly id = 'wolfVote';
  override teamRefusal(g: GameView, members: Seat[]) {
    if (this.tooEarly(g)) return 'noKnifeYet';
    return wolfBewitched(g) ? 'sealed' : super.teamRefusal(g, members);
  }
  /** 有的板子第一夜不能刀人，狼队只见面 */
  private tooEarly(g: GameView) {
    return g.s.round === 1 && g.s.rules.firstKnife === false;
  }
  override refusesTarget(g: GameView, target: Seat) {
    return super.refusesTarget(g, target) ?? (mistTonight(g)?.includes(target) === false ? 'outsideMist' : null);
  }
  settle(g: GameContext, votes: Record<Seat, Seat | null>) {
    const count = new Map<Seat, number>();
    for (const x of Object.values(votes)) if (x !== null) count.set(x, (count.get(x) ?? 0) + 1);
    const max = Math.max(0, ...count.values());
    const voted = [...count].filter(([, c]) => c === max).map(([x]) => x).sort((a, b) => a - b);
    // 有雾的晚上一定要刀，都没选就在圈定的人里随机
    const top = voted.length ? voted : (mistTonight(g) ?? []).filter((x) => g.isAlive(x) && !this.refusesTarget(g, x));
    const target = top.length ? top[g.random(top.length)] : null;
    if (target !== null) g.attack(this.isSlaughter(g) ? 'slaughtered' : 'knife', g.aim(target));
    g.log(false, 'packKnife', { votes, target });
  }
  /** 今晚有没有金刚狼用了完杀 */
  private isSlaughter(g: GameView) {
    return g.s.players.some((p) => g.usage(p.seat, 'slaughter').lastRound === g.s.round);
  }
  override info(g: GameView) {
    const teammates = g.s.players.map((p) => p.seat).filter((x) => g.has(x, this.id));
    const early = this.tooEarly(g);
    const sealed = !early && this.teamRefusal(g, teammates.filter((x) => g.isAlive(x))) !== null;
    const mist = mistTonight(g);
    // 狼队知道狼鸦之爪是谁，他还没有入队也知道
    const raven = g.s.players.map((p) => p.seat).filter((x) => g.has(x, 'ravenJoin') && !teammates.includes(x));
    return {
      teammates, votes: { ...g.s.night.teamVotes[this.id] }, ...(mist && { mist }), ...(raven.length && { raven }), ...(sealed ? { sealed } : {}), ...(early && { early }),
    };
  }
}

/** 完杀：把狼队今晚这一刀变成一次掉光对方所有的牌，守护和解药都无效。一局一次，自己掉过牌就不能用。 */
export class Slaughter extends NightSkill {
  readonly id = 'slaughter';
  override readonly pick = 0;
  override readonly perGame = { times: 1, code: 'alreadyDone' };
  protected override ready(g: GameView, me: Seat) {
    return g.at(me).lost.length > 0 ? 'cardLost' : null;
  }
  protected use() {}
  override info(g: GameView, me: Seat) {
    return { canSlaughter: !this.refusal(g, me) };
  }
}
