import assert from 'node:assert/strict';
import { apply, newGame, nightInfo, RuleError, type Action, type GameState, type RoleName } from './api.ts';

/** 自己配的一桌：座位按写的顺序 */
export class Play {
  s: GameState;
  constructor(roles: RoleName[] | GameState, sheriff = false) {
    this.s = !Array.isArray(roles) ? roles : newGame({ board: { roles, rules: { sheriff } }, seed: 1, roles });
  }
  do(...actions: Action[]) { for (const a of actions) this.s = apply(this.s, a); return this; }
  next() { return this.do({ type: 'next' }); }
  rejects(a: Action, code: string) {
    assert.throws(() => apply(this.s, a), (e: unknown) => e instanceof RuleError && e.code === code);
    return this;
  }
  get step() { return this.s.phase.kind === 'night' ? this.s.steps[this.s.phase.step] : this.s.phase.kind; }
  /** 走到这一步或这个阶段，什么都不做 */
  to(step: string) {
    for (let i = 0; this.step !== step; i++) {
      assert.ok(i < 60 && this.s.phase.kind !== 'ended', `走不到 ${step}，停在 ${this.step}`);
      this.next();
    }
    return this;
  }
  /** 走到第 n 夜的这一步 */
  night(n: number, step: string) {
    while (this.s.round < n || this.s.phase.kind !== 'night') this.next();
    return this.to(step);
  }
  knife(target: number) {
    this.to('wolves');
    for (const p of this.s.players) if (p.alive && nightInfo(this.s, p.seat)) this.do({ type: 'wolfVote', seat: p.seat, target });
    return this;
  }
  dawn() { while (this.s.phase.kind === 'night') this.next(); return this; }
  day() { return this.dawn().to('speech'); }
  /** 投票：其余的人弃票 */
  vote(target: number, ...voters: number[]) {
    this.to('exileVote');
    const all = this.s.phase.kind === 'exileVote' ? this.s.phase.voters : [];
    for (const seat of all) this.do({ type: 'vote', seat, target: !voters.length || voters.includes(seat) ? target : null });
    return this;
  }
  alive(seat: number) { return this.s.players[seat - 1].alive; }
  causes(seat: number) { return this.s.players[seat - 1].causes; }
  seen(type: string) { return this.s.log.filter((e) => e.public && e.type === type); }
}
