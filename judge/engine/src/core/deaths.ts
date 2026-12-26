import { isDeathDelayer, isDeathListener, type CauseId, type Deed, type Seat } from '../contract/index.ts';
import type { Deaths, Judge, MatchBase } from './ports.ts';

type Needs = Pick<MatchBase, 's' | 'context' | 'at' | 'owned' | 'unaware' | 'skillsOf' | 'cause' | 'now' | 'loseCard'> & { judge: Pick<Judge, 'check'> };

/** 出局：检查免疫，带上跟随的人，再请 WinJudge 判定胜负 */
export class DeathService implements Deaths {
  private readonly m: Needs;
  constructor(m: Needs) {
    this.m = m;
  }

  /** 传多个人就是同时出局，只判定一次胜负。返回新出局的人。 */
  strike(target: Seat | Seat[], cause: CauseId, by: Seat[] = []): Seat[] {
    this.m.cause(cause);
    const dead = [target].flat().flatMap((x) => {
      const fallen = this.fall(x, cause);
      if (fallen.length) this.deed('out', x, cause, by);
      return fallen;
    });
    if (dead.length) this.m.judge.check();
    return dead;
  }

  private fall(seat: Seat, cause: CauseId): Seat[] {
    const { m } = this;
    const p = m.at(seat);
    // 模仿来的身份不怕的，他也不怕。谍影重重里没猜对的，什么都怕
    const immune = !m.unaware(seat) && [m.context.roleOf(seat), ...(p.disguise ? [m.context.role(p.disguise)] : [])].some((r) => r.immune.includes(cause));
    if (immune || m.owned(seat).some((k) => k.immune.includes(cause))) return [];
    const shields = this.protections(seat, cause);
    if (shields.length) {
      // 白天挡下的也算功劳。夜里的在夜晚结算时记。
      if (p.alive && m.s.phase.kind !== 'night') this.deed('saved', seat, cause, shields.map((x) => x.by));
      return [];
    }
    if (!p.alive) {
      // 同一晚又中刀又中毒：两个死因都记，之后只要有一个不许发动技能就不能发动
      if (!p.out && !p.causes.includes(cause)) p.causes.push(cause);
      return [];
    }
    if (m.skillsOf(seat).filter(isDeathDelayer).some((k) => k.delays(m.context, seat, cause))) return [];
    p.causes.push(cause);
    const followers = m.skillsOf(seat).filter(isDeathListener).flatMap((k) => k.onDeath(m.context, seat, cause));
    let rest: Seat[] = [];
    // 还有下一张牌就换牌，没有才算出局
    if (p.cards.length > 1) {
      m.loseCard(seat);
      if (m.cause(cause).takesAllCards) rest = this.fall(seat, cause).slice(1);
    } else p.alive = false;
    // 夜里已经因别的原因出局的人也要跟：又刀又殉情，两个死因都记
    const night = m.s.phase.kind === 'night';
    return [seat, ...rest, ...followers.filter((f) => night || m.at(f.seat).alive).flatMap((f) => {
      const fallen = this.fall(f.seat, f.cause);
      // 跟着出局的人，记在带走他的人头上
      if (fallen.length) this.deed('out', f.seat, f.cause, [seat]);
      return fallen;
    })];
  }

  /** 现在有效的限时免疫 */
  protections(seat: Seat, cause: CauseId) {
    const { unstoppable } = this.m.cause(cause);
    return this.m.at(seat).protections.filter((x) => x.round === this.m.s.round && (x.absolute || (!unstoppable && (x.causes?.includes(cause) ?? true)))
      && !(x.byDay && this.m.s.phase.kind === 'night'));
  }

  /** 记功过，计分用 */
  deed(kind: Deed['kind'], target: Seat, cause: CauseId, by: (Seat | null)[]) {
    for (const x of new Set(by)) if (x) this.m.s.deeds.push({ by: x, kind, target, cause, ...this.m.now() });
  }
}
