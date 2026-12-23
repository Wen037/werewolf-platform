import { describe, expect, it } from 'vitest';
import { content, engine, type GameState } from '../engine/src/index.ts';
import { boards } from '../shared/boards.ts';
import { turnOf } from '../worker/night.ts';
import { Table } from './table.ts';

describe('results a player must see after confirming', () => {
  const mirror = boards.find((b) => b.id === 'mirror')!;
  it.each(Object.keys(mirror.roles).filter((r) => r !== 'hiddenWolf'))('the Hidden Wolf learns it became %s, and nobody else does', (role) => {
    const t = Table.start('mirror', mirror.players, 5);
    const wolf = t.who('hiddenWolf');
    t.do('t1', { type: 'nightfall' });
    t.waitFor('hiddenWolf');
    const others = t.tokens.filter((x) => x !== wolf);
    const before = others.map((x) => JSON.stringify(t.view(x)));
    expect(t.view(wolf).game!.me!.mimic).toBeNull();
    t.do(wolf, { type: 'move', skill: 'mimic', targets: [t.seat(t.who(role))] });
    expect(t.view(wolf).game!.me!.mimic).toBe(role);
    expect(t.turn(wolf)!.used).toEqual([{ skill: 'mimic', targets: [t.seat(t.who(role))] }]);
    expect(others.map((x) => JSON.stringify(t.view(x)))).toEqual(before);
    // Still there after the night, for a look at the card.
    while (t.stage.kind === 'night') t.wait();
    expect(t.view(wolf).game!.me!.mimic).toBe(role);
    expect(JSON.stringify(t.view('screen'))).not.toContain('mimic');
  });

  it.each([['guard', ['guard']], ['witch', ['poison']], ['mirror', ['check']], ['hunter', []], ['wolf', []], ['villager', []]])('a Hidden Wolf that mimicked %s may use %j on the next night', (role, skills) => {
    const t = Table.start('mirror', mirror.players, 5);
    const wolf = t.who('hiddenWolf');
    const target = t.seat(t.who(role));
    t.do('t1', { type: 'nightfall' });
    t.waitFor('hiddenWolf');
    t.do(wolf, { type: 'move', skill: 'mimic', targets: [target] });
    let s = t.s.game!.state;
    const me = t.seat(wolf);
    s = { ...s, round: 2, phase: { kind: 'night', step: s.steps.indexOf('hiddenWolf') } };
    expect(turnOf(s, me, [])!.skills.map((k) => k.skill)).toEqual(skills);
    // Shown on the seat every night, from what the server keeps for that player alone.
    expect(t.view(wolf).game!.me!.past).toContainEqual({ kind: 'skill', night: 1, skill: 'mimic', targets: [target], result: role });
  });

  /** Night 2 cannot be played in a room yet, so put the engine there directly. */
  const night2 = (board: string, step: string, change: Partial<GameState> = {}) => {
    const s = engine.newGame({ board: board as keyof typeof content.boards, seed: 3 });
    return { ...s, ...change, round: 2, phase: { kind: 'night', step: s.steps.indexOf(step) } } as GameState;
  };
  const seatOf = (s: GameState, role: string) => s.players.find((p) => p.role === role)!.seat;

  it('the witch is offered only the potions she may use', () => {
    const witchAt = (hit: number | 'self' | null, change: (s: GameState, me: number) => void = () => {}) => {
      const s = structuredClone(night2('classic', 'witch'));
      const me = seatOf(s, 'witch');
      const target = hit === 'self' ? me : hit;
      if (target) s.night.attacks.push({ cause: 'knife', target, aimed: target, by: [] });
      change(s, me);
      return turnOf(s, me, [])!.skills.map((k) => k.skill);
    };
    const used = (skill: string) => (s: GameState, me: number) => {
      s.players[me - 1]!.usage[skill] = { times: 1, lastRound: 1, last: [1], targets: [1], hit: [1] };
    };
    const victim = seatOf(night2('classic', 'witch'), 'villager');
    expect(witchAt(victim)).toEqual(['save', 'poison']);
    expect(witchAt(null)).toEqual(['poison']);
    expect(witchAt('self')).toEqual(['poison']);
    expect(witchAt(victim, used('poison'))).toEqual(['save']);
    expect(witchAt(victim, used('save'))).toEqual(['poison']);
  });
  it('the Mirror Girl and the Gargoyle see the exact role', () => {
    for (const [board, step, role] of [['mirror', 'mirror', 'mirror'], ['gargoyle', 'gargoyle', 'gargoyle']] as const) {
      const s = night2(board, step);
      const [me, target] = [seatOf(s, role), seatOf(s, 'witch')];
      const next = engine.apply(s, { type: 'check', seat: me, target });
      expect(turnOf(next, me, [])!.checked).toEqual([{ seat: target, result: 'witch' }]);
    }
  });
  it('the Gravekeeper sees whether yesterday’s exile was good, or that there was none', () => {
    const s = night2('gargoyle', 'gravekeeper');
    const me = seatOf(s, 'gravekeeper');
    expect(turnOf(s, me, [])!.exiled).toBeNull();
    const wolf = seatOf(s, 'wolf');
    expect(turnOf({ ...s, exiledToday: wolf }, me, [])!.exiled).toEqual({ seat: wolf, camp: 'wolf' });
  });
  it('the Masked Wolf sees whether a player is dancing', () => {
    let s = night2('dance', 'dancer');
    const [dancer, masker] = [seatOf(s, 'dancer'), seatOf(s, 'masker')];
    const pool = s.players.map((p) => p.seat).filter((x) => x !== masker).slice(0, 3);
    s = engine.apply(s, { type: 'dance', seat: dancer, targets: pool });
    s = { ...s, phase: { kind: 'night', step: s.steps.indexOf('masker') } } as GameState;
    expect(turnOf(s, masker, [])!.dancing).toBeUndefined();
    expect(turnOf(engine.apply(s, { type: 'peek', seat: masker, target: pool[0] }), masker, [])!.dancing).toEqual({ seat: pool[0], yes: true });
    expect(turnOf(engine.apply(s, { type: 'peek', seat: masker, target: masker }), masker, [])!.dancing).toEqual({ seat: masker, yes: false });
  });
});
