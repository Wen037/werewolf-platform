import { describe, expect, it } from 'vitest';
import { roles } from '../shared/boards.ts';
import type { RoomAction, RoomView } from '../shared/protocol.ts';
import { pastLines } from '../src/past-text.ts';
import { deviceView, newTestRoom, testAction, testTimeUp, watch } from '../worker/test-room.ts';
import { act, seen, Table } from './table.ts';

function atWolves(seed = 7, board = 'classic') {
  const t = Table.start(board, 12, seed);
  t.do('t1', { type: 'nightfall' });
  t.waitFor('wolves');
  const wolves = t.tokens.filter((x) => t.turn(x)?.votes);
  const prey = t.tokens.filter((x) => roles[t.roleOf(x)]!.camp !== 'wolf').map(t.seat);
  const vote = (x: string, seat: number | null) => t.do(x, { type: 'move', skill: 'wolfVote', targets: seat === null ? [] : [seat] });
  const sure = (x: string) => t.do(x, { type: 'confirmKill' });
  const others = () => ['screen', ...t.tokens.filter((x) => !wolves.includes(x))].map((x) => JSON.stringify(t.view(x)));
  return { t, wolves, prey, vote, sure, others };
}
/** Whom the engine attacked in the end. It only acts once the wolves have closed their eyes. */
function attacked(t: Table) {
  t.waitFor('witch');
  return t.s.game!.state.log.find((e) => e.type === 'packKnife')!.target;
}
const pastText = (t: Table, x: string) => pastLines(t.view(x).game!.me!.past, t.seat(x), 'zh', '').map((l) => l.text).join('\n');

describe('the pack confirms its kill', () => {
  it('and is told at once whom chance picked in a tie, which then stands', () => {
    const results = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const { t, wolves, prey, vote, sure, others } = atWolves(seed);
      const before = others();
      const { endsAt } = t.s.game!;
      wolves.forEach((w, i) => vote(w, prey[i]!));
      for (const w of wolves.slice(0, -1)) sure(w);
      expect(t.turn(wolves[0]!)).toMatchObject({ unsure: [t.seat(wolves.at(-1)!)] });
      expect(t.turn(wolves[0]!)!.kill).toBeUndefined();
      sure(wolves.at(-1)!);
      const { kill } = t.turn(wolves[0]!)!;
      expect(kill).toHaveLength(1);
      for (const w of wolves) expect(t.turn(w)).toMatchObject({ unsure: [], kill });
      // Nobody else gets a message, and the step is as long as ever.
      expect(others()).toEqual(before);
      expect(t.s.game!.endsAt).toBe(endsAt);
      expect(() => vote(wolves[0]!, prey[5]!)).toThrow('tooLate');
      expect(() => t.do(wolves[0]!, { type: 'takeBack' })).toThrow('tooLate');
      t.do(wolves[0]!, { type: 'chat', text: '好' });
      expect(t.turn(wolves[1]!)!.kill).toEqual(kill);
      t.wait();
      expect(attacked(t)).toBe(kill![0]);
      results.add(prey.indexOf(kill![0]!));
      // Only the result: the card does not say which wolf chose whom.
      expect(pastText(t, wolves[0]!)).toContain(`，狼队刀 ${kill![0]} 号\n`);
      expect(pastText(t, wolves[0]!)).not.toMatch(/(你|号)刀/);
    }
    expect(results.size).toBeGreaterThan(1);
  });

  it('or changes it, and then only who changed has to confirm again', () => {
    const { t, wolves, prey, vote, sure } = atWolves();
    for (const w of wolves) vote(w, prey[0]!);
    sure(wolves[0]!);
    sure(wolves[1]!);
    vote(wolves[0]!, prey[1]!);
    expect(t.turn(wolves[1]!)!.unsure).toEqual(wolves.filter((w) => w !== wolves[1]).map(t.seat));
  });

  it('only after choosing, where nobody is a choice too', () => {
    const { t, wolves, vote, sure, others } = atWolves();
    expect(() => sure(wolves[0]!)).toThrow('refused');
    expect(() => sure(t.who('villager'))).toThrow('notNow');
    for (const w of wolves) { vote(w, null); sure(w); }
    expect(t.turn(wolves[0]!)!.kill).toEqual([]);
    expect(others().join()).not.toMatch(/unsure|"kill"/);
    t.wait();
    expect(attacked(t)).toBeNull();
  });

  it('or lets the time run out: the choices count, and the result shows all the same', () => {
    const lengths = [true, false].map((confirms) => {
      const { t, wolves, prey, vote, sure } = atWolves();
      vote(wolves[0]!, prey[0]!);
      vote(wolves[1]!, prey[1]!);
      if (confirms) for (const w of wolves) { vote(w, prey[0]!); sure(w); }
      t.wait();
      const closing = t.s.game!.endsAt! - t.now;
      const note = t.view(wolves[2]!).game!.me!.past.find((n) => n.kind === 'pack');
      expect(note).toMatchObject({ target: attacked(t) });
      expect(pastText(t, wolves[2]!)).toContain(`刀 ${attacked(t)} 号`);
      expect(JSON.stringify(t.view(t.who('villager')))).not.toContain('"target"');
      return closing;
    });
    expect(lengths).toEqual([6_000, 6_000]);
  });
});

it('a wolf who kills alone settles it alone, also for nobody', () => {
  for (const nobody of [false, true]) {
    const t = Table.start('gargoyle', 12, 7);
    const loner = t.who('gargoyle');
    // The pack is gone.
    const { players } = t.s.game!.state;
    for (const p of players) if (p.role === 'wolf' || p.role === 'wolfKing') p.alive = false;
    t.do('t1', { type: 'nightfall' });
    t.waitFor('wolves');
    expect(t.turn(loner)!.unsure).toEqual([t.seat(loner)]);
    const target = t.turn(loner)!.skills[0]!.seats.find((x) => x !== t.seat(loner))!;
    if (!nobody) t.do(loner, { type: 'choose', skill: 'knife', targets: [target] });
    t.do(loner, { type: 'confirmKill' });
    expect(t.turn(loner)!.kill).toEqual(nobody ? [] : [target]);
    expect(() => t.do(loner, { type: 'choose', skill: 'knife', targets: [target] })).toThrow('tooLate');
    t.wait();
    expect(t.s.game!.state.players[t.seat(loner) - 1]!.usage.knife?.last).toEqual(nobody ? undefined : [target]);
  }
});

it('a lone wolf with two kills in this step can use one and still has the other', () => {
  const t = Table.start('gargoyle', 12, 7);
  const loner = t.who('gargoyle');
  for (const p of t.s.game!.state.players) {
    if (p.role === 'wolf' || p.role === 'wolfKing') p.alive = false;
    // As the Treasure Master gets it after an exile.
    if (p.role === 'gargoyle') p.granted.push({ skill: 'extraKnife', step: 'wolves', from: 1, to: 1 });
  }
  t.do('t1', { type: 'nightfall' });
  t.waitFor('wolves');
  const [a, b] = t.turn(loner)!.skills[0]!.seats.filter((x) => x !== t.seat(loner));
  t.do(loner, { type: 'choose', skill: 'knife', targets: [a!] });
  t.do(loner, { type: 'move', skill: 'knife', targets: [a!] });
  expect(t.turn(loner)!.skills.map((k) => k.skill)).toEqual(['extraKnife']);
  t.do(loner, { type: 'move', skill: 'extraKnife', targets: [b!] });
  t.waitFor('witch');
  expect(t.turn(t.who('witch'))!.knives).toEqual([a, b]);
});

it('the robot confirms last, with the vote of most of the pack', () => {
  let games = 0;
  for (let seed = 1; games < 5; seed++) {
    const s0 = Table.start('classic', 12, seed).s;
    let s = act(act(s0, 't1', { type: 'endGame' }), 't12', { type: 'stand' });
    s = act(s, 't1', { type: 'addRobot', seat: 12, lang: 'zh' });
    const t = new Table(act(s, 't1', { type: 'start' }, 0, seed));
    if (t.s.game!.state.players[11]!.role !== 'wolf') continue;
    games++;
    t.do('t1', { type: 'nightfall' });
    t.waitFor('wolves');
    const people = t.tokens.filter((x) => t.view(x).me.seat !== null && x !== 'robot' && t.view(x).me.seat !== 12 && t.turn(x)?.votes);
    const prey = t.s.game!.state.players.filter((p) => p.role !== 'wolf').map((p) => p.seat);
    people.forEach((w, i) => t.do(w, { type: 'move', skill: 'wolfVote', targets: [prey[i === 2 ? 1 : 0]!] }));
    for (const w of people) {
      expect(t.turn(people[0]!)!.votes).not.toHaveProperty('12');
      t.do(w, { type: 'confirmKill' });
    }
    expect(t.turn(people[0]!)).toMatchObject({ votes: { 12: prey[0] }, unsure: [], kill: [prey[0]] });
    t.wait();
    expect(attacked(t)).toBe(prey[0]);
  }
});

describe('in a test room', () => {
  const outside = { now: 0, seed: () => 7, id: () => 'x', online: new Set<string>() };
  function start() {
    let s = newTestRoom('4821', '375', 'classic', 'me', '甲', 'a1');
    let viewer = { token: 'me', watching: null as number | null };
    const go = (a: RoomAction) => { s = testAction(s, viewer, a, [viewer], outside); };
    go({ type: 'start' });
    while (!(s.game!.stage.kind === 'night' && s.game!.stage.part === 'act' && s.game!.stage.step === 'wolves')) s = testTimeUp(s, [viewer], { ...outside, now: 0 });
    const wolves = s.game!.state.players.filter((p) => p.role === 'wolf').map((p) => p.seat);
    const look = (seat: number) => { s = watch(s, viewer, seat); viewer = { ...viewer, watching: seat }; };
    const view = (): RoomView => deviceView(s, viewer, seen());
    const prey = s.game!.state.players.filter((p) => p.role !== 'wolf').map((p) => p.seat);
    return { go, look, view, wolves, prey };
  }
  it('one tap confirms for the whole pack', () => {
    const { go, look, view, wolves, prey } = start();
    look(wolves[0]!);
    go({ type: 'move', skill: 'wolfVote', targets: [prey[0]!] });
    go({ type: 'confirmKill' });
    expect(view().game!.me!.turn!.kill).toEqual([prey[0]]);
  });
  it('except for wolves the tester has voted with, so that a tie can be tried', () => {
    const { go, look, view, wolves, prey } = start();
    for (const [i, w] of wolves.slice(0, 2).entries()) {
      look(w);
      go({ type: 'move', skill: 'wolfVote', targets: [prey[i]!] });
    }
    go({ type: 'confirmKill' });
    expect(view().game!.me!.turn!.unsure).toEqual([wolves[0]]);
    look(wolves[0]!);
    go({ type: 'confirmKill' });
    expect(view().game!.me!.turn!.kill).toHaveLength(1);
  });
});
