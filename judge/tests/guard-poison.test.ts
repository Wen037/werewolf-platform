import { describe, expect, it } from 'vitest';
import { findBoard, guardMeetsPoison } from '../shared/boards.ts';
import { GUARD_POISON, type GuardPoison } from '../shared/protocol.ts';
import { boardRules, guardPoisonRules } from '../src/guide-text.ts';
import { linesOf } from '../src/review-text.ts';
import { parseMessage } from '../worker/parse.ts';
import { rulesOf } from '../worker/room-state.ts';
import { act, Table } from './table.ts';

const again = (board: string, players: number, rule?: GuardPoison) => {
  const t = Table.start(board, players, 5);
  let s = act(t.s, 't1', { type: 'endGame' });
  if (rule) s = act(s, 't1', { type: 'setGuardPoison', rule });
  t.s = act(s, 't1', { type: 'start' }, 0, 5);
  return t;
};
/** The Witch poisons the villager whom the Guard protects. Returns who of the two is out at dawn. */
function poisoned(rule?: GuardPoison) {
  const t = again('beauty', 12, rule);
  const [guard, witch, victim] = [t.who('guard'), t.who('witch'), t.who('villager')];
  t.do('t1', { type: 'nightfall' });
  t.waitFor('guard');
  t.do(guard, { type: 'move', skill: 'guard', targets: [t.seat(victim)] });
  t.waitFor('witch');
  t.do(witch, { type: 'move', skill: 'poison', targets: [t.seat(victim)] });
  while (t.stage.kind === 'night') t.wait();
  const alive = (token: string) => t.s.game!.state.players[t.seat(token) - 1]!.alive;
  return { t, witch, victim, alive: { witch: alive(witch), victim: alive(victim) } };
}

describe('what a guard does against poison', () => {
  it.each([[undefined, true, false], ['kills', true, false], ['blocks', true, true], ['bounces', false, true]] as const)('%s', (rule, witch, victim) => {
    expect(poisoned(rule).alive).toEqual({ witch, victim });
  });

  it('is changed by the host only, before the game only, and everyone sees it', () => {
    const t = Table.start('beauty', 12, 5);
    expect(() => t.do('t1', { type: 'setGuardPoison', rule: 'blocks' })).toThrow('gameOn');
    t.do('t1', { type: 'endGame' });
    expect(t.view('t2').guardPoison).toBe('kills');
    expect(() => t.do('t2', { type: 'setGuardPoison', rule: 'blocks' })).toThrow('notHost');
    t.do('t1', { type: 'setGuardPoison', rule: 'blocks' });
    expect(t.view('t2').guardPoison).toBe('blocks');
    expect(() => parseMessage('{"type":"setGuardPoison","rule":"x"}')).toThrow('badRequest');
    expect(parseMessage('{"type":"setGuardPoison","rule":"bounces"}')).toMatchObject({ rule: 'bounces' });
  });

  it('only matters where somebody can guard and somebody can poison', () => {
    const has = (id: string) => guardMeetsPoison(findBoard(id)!);
    expect([has('beauty'), has('merchant'), has('classic'), has('guessRoles'), has('custom:wolf2-guard1-villager4')]).toEqual([true, true, false, false, false]);
    expect(rulesOf({ ...Table.start('classic', 12, 5).s, guardPoison: 'bounces' })).toEqual({});
  });

  it('says in the review that the poison came back, and tells nobody during the game', () => {
    const { t, witch } = poisoned('bounces');
    const { state } = t.s.game!;
    expect(state.log.some((e) => e.type === 'bounced')).toBe(true);
    for (const token of t.tokens) expect(JSON.stringify(t.view(token))).not.toContain('bounced');
    const review = { events: state.log, players: state.players.map((p) => ({ roles: [p.role] })) } as never;
    const seat = t.seat(witch);
    expect(linesOf(review, { night: 1 }, 'zh').find((x) => x.text.includes('弹回'))!.who).toContain(String(seat));
  });

  it('is in the guide of the room', () => {
    for (const rule of GUARD_POISON) for (const lang of ['zh', 'en'] as const) {
      expect(boardRules(findBoard('beauty')!, rule).map((x) => x.text[lang]).join()).toContain(guardPoisonRules[rule].text[lang]);
    }
    expect(boardRules(findBoard('classic')!, 'blocks').map((x) => x.title.zh)).not.toContain('守卫和毒药');
  });
});
