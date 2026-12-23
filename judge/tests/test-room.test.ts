import { describe, expect, it } from 'vitest';
import { content } from '../engine/src/index.ts';
import { Match } from '../engine/src/core/match.ts';
import { boards, findBoard, roles } from '../shared/boards.ts';
import type { RoomAction, TestAction } from '../shared/protocol.ts';
import { addMember, newRoom, type RoomState } from '../worker/room-state.ts';
import { deviceView, newTestRoom, testAction, testTimeUp, watch, type Viewer } from '../worker/test-room.ts';
import { act, seen } from './table.ts';

/** A tester alone in a test room, with fixed randomness. */
class Tester {
  now = 1_000;
  me: Viewer = { token: 'H', watching: null };
  s: RoomState;
  private n: number;
  constructor(board = 'classic', seed = 7) {
    this.n = seed;
    this.s = newTestRoom('4821', '375', board, 'H', '房主', 'a1');
  }
  private outside = () => ({ now: this.now, seed: () => (this.n = (this.n * 1103515245 + 12345) % 2 ** 31) >>> 8, id: () => `game-${this.n}`, online: new Set<string>() });
  do(a: Exclude<RoomAction | TestAction, { type: 'watch' }>) {
    this.s = testAction(this.s, this.me, a, [this.me], this.outside());
  }
  watch(seat: number) {
    this.s = watch(this.s, this.me, seat);
    this.me = { ...this.me, watching: seat };
  }
  wait() {
    this.now = this.s.game!.endsAt!;
    this.s = testTimeUp(this.s, [this.me], this.outside());
  }
  waitFor(step: string) {
    while (!(this.stage.kind === 'night' && this.stage.part === 'act' && this.stage.step === step)) this.wait();
  }
  get view() {
    return deviceView(this.s, this.me, seen('H'));
  }
  get stage() {
    return this.s.game!.stage;
  }
  /** Seats with this role, leaving out the host's own seat. */
  seats = (role: string) => this.view.tester!.seats.filter((x) => x.roles.includes(role) && x.seat !== 1).map((x) => x.seat);
}

describe('a real room', () => {
  const real = () => {
    let s = newRoom('4821', '375', 'classic', 't1', '玩家1', 'a1');
    for (let n = 2; n <= 12; n++) s = addMember(s, `t${n}`, 'player', `玩家${n}`, `a${n}`);
    for (let n = 1; n <= 12; n++) s = act(s, `t${n}`, { type: 'sit', seat: n });
    return act(s, 't1', { type: 'start' });
  };
  it('never shows the host anyone else’s role, even if the device claims to watch a seat', () => {
    const s = real();
    const own = deviceView(s, { token: 't1', watching: null }, seen());
    expect(own).toMatchObject({ test: false, me: { seat: 1 } });
    expect(own.tester).toBeUndefined();
    expect(deviceView(s, { token: 't1', watching: 5 }, seen())).toEqual(own);
  });
  it('refuses to switch seats', () => {
    expect(() => watch(real(), { token: 't1', watching: null }, 5)).toThrow('badRequest');
  });
});

describe('a test room', () => {
  it('keeps every seat filled when the tester moves, stands or changes the board', () => {
    const t = new Tester();
    const full = () => t.view.seats.length === findBoard(t.s.board)!.players && t.view.seats.every((x) => x.name && (x.online || x.name === '房主'));
    expect(full()).toBe(true);
    t.do({ type: 'sit', seat: 5 });
    expect(t.view.me.seat).toBe(5);
    expect(full()).toBe(true);
    t.do({ type: 'stand' });
    expect(full()).toBe(true);
    for (const b of boards) {
      t.do({ type: 'setBoard', board: b.id });
      expect(full(), b.id).toBe(true);
    }
  });

  it('lets screens in but no players, and tells screens no roles', () => {
    const t = new Tester();
    expect(() => addMember(t.s, 'A', 'player', '小满', 'a2')).toThrow('testRoom');
    t.s = addMember(t.s, 'S', 'screen');
    t.do({ type: 'start' });
    const screen: Viewer = { token: 'S', watching: 3 };
    const view = deviceView(t.s, screen, seen());
    expect(view.tester).toBeUndefined();
    expect(view.game!.me).toBeNull();
    expect(() => watch(t.s, screen, 3)).toThrow('notHost');
    expect(() => testAction(t.s, screen, { type: 'skipStage' }, [], { now: 0, seed: () => 1, id: () => '', online: new Set() })).toThrow('notHost');
  });

  it('shows exactly the phone of the seat switched to, and deals different roles again', () => {
    const t = new Tester();
    t.do({ type: 'start' });
    const deal = () => JSON.stringify(t.view.tester!.seats.map((x) => x.roles));
    const first = deal();
    for (let seat = 1; seat <= 12; seat++) {
      t.watch(seat);
      expect(t.view.me.seat).toBe(seat);
      expect(t.view.game!.me!.cards.map((c) => c.role)).toEqual(t.view.tester!.seats[seat - 1]!.roles);
    }
    t.do({ type: 'redeal' });
    expect(t.stage).toEqual({ kind: 'cards' });
    expect(deal()).not.toBe(first);
  });

  it('waits for the tester’s own seat before night falls', () => {
    const t = new Tester();
    t.do({ type: 'start' });
    t.watch(4);
    t.do({ type: 'ready' });
    expect(t.stage.kind).toBe('cards');
    t.watch(1);
    t.do({ type: 'ready' });
    expect(t.stage).toMatchObject({ kind: 'night', part: 'fall' });
  });

  it('simulated wolves vote together, and follow the tester’s vote', () => {
    const t = new Tester();
    t.do({ type: 'start' });
    const wolves = t.seats('wolf');
    t.waitFor('wolves');
    t.watch(wolves[0]!);
    const aims = () => t.view.game!.me!.turn!.votes!;
    expect(new Set(Object.values(aims())).size).toBe(1);
    const prey = t.seats('seer')[0] ?? t.seats('villager')[0]!;
    t.do({ type: 'move', skill: 'wolfVote', targets: [prey] });
    for (const w of wolves) expect(aims()[w]).toBe(prey);
  });

  it('acts for a player nobody touched, but not for one the tester looked at', () => {
    const checks = (look: boolean) => {
      let total = 0;
      for (let seed = 1; seed <= 12; seed++) {
        const t = new Tester('classic', seed);
        t.do({ type: 'start' });
        const [seer] = t.seats('seer');
        if (!seer) continue;
        t.waitFor('seer');
        if (look) for (const seat of [seer, 1]) t.watch(seat);
        t.do({ type: 'skipStage' });
        total += new Match(content, t.s.game!.state).context.usage(seer, 'checkCamp').times;
      }
      return total;
    };
    expect(checks(false)).toBeGreaterThan(5);
    expect(checks(true)).toBe(0);
  });

  it.each(boards)('$id plays itself to the end', (b) => {
    for (const seed of [1, 2, 3]) {
      const t = new Tester(b.id, seed);
      t.do({ type: 'start' });
      for (const x of t.view.tester!.seats) for (const id of x.roles) expect(roles).toHaveProperty(id);
      for (let i = 0; t.stage.kind !== 'over'; i++) {
        expect(i).toBeLessThan(1500);
        t.do({ type: 'skipStage' });
      }
      expect(() => t.do({ type: 'skipStage' })).toThrow('notNow');
      t.do({ type: 'endGame' });
      expect(t.view.game).toBeNull();
    }
  });
});
