import { describe, expect, it } from 'vitest';
import { wolfCanGuard, customId, findBoard } from '../shared/boards.ts';
import { WOLF_GUARD, type WolfGuard } from '../shared/protocol.ts';
import { boardRules, wolfGuardRules } from '../src/guide-text.ts';
import { linesOf } from '../src/review-lines.ts';
import { parseMessage } from '../worker/parse.ts';
import { rulesOf } from '../worker/room-state.ts';
import { act, Table } from './table.ts';

const again = (board: string, players: number, rule?: WolfGuard) => {
  const t = Table.start(board, players, 5);
  let s = act(t.s, 't1', { type: 'endGame' });
  if (rule) s = act(s, 't1', { type: 'setWolfGuard', rule });
  t.s = act(s, 't1', { type: 'start' }, 0, 5);
  return t;
};
/** The Hidden Wolf mimics the Guard, then guards the villager whom the Witch poisons in the second night. Returns who of the two is out at dawn. */
function poisoned(rule?: WolfGuard) {
  const t = again('mirror', 12, rule);
  const [wolf, witch, victim] = [t.who('hiddenWolf'), t.who('witch'), t.who('villager')];
  const stage = (): string => t.stage.kind;
  const use = (token: string, step: string, skill: string, target: string) => {
    t.waitFor(step);
    t.do(token, { type: 'move', skill, targets: [t.seat(target)] });
  };
  t.do('t1', { type: 'nightfall' });
  use(wolf, 'hiddenWolf', 'mimic', t.who('guard'));
  while (stage() === 'night') t.wait();
  while (stage() !== 'night') {
    if (stage() === 'speech') t.do('t1', { type: 'next' });
    else t.wait();
  }
  use(wolf, 'hiddenWolf', 'guard', victim);
  use(witch, 'witch', 'poison', victim);
  while (stage() === 'night') t.wait();
  const alive = (token: string) => t.s.game!.state.players[t.seat(token) - 1]!.alive;
  return { t, witch, alive: { witch: alive(witch), victim: alive(victim) } };
}

describe('what the Hidden Wolf does against poison after mimicking the Guard', () => {
  it.each([[undefined, true], ['blocks', true], ['bounces', false]] as const)('%s', (rule, witch) => {
    expect(poisoned(rule).alive).toEqual({ witch, victim: true });
  });

  it('is changed by the host only, before the game only, and everyone sees it', () => {
    const t = Table.start('mirror', 12, 5);
    expect(() => t.do('t1', { type: 'setWolfGuard', rule: 'blocks' })).toThrow('gameOn');
    t.do('t1', { type: 'endGame' });
    expect(t.view('t2').wolfGuard).toBe('blocks');
    expect(() => t.do('t2', { type: 'setWolfGuard', rule: 'blocks' })).toThrow('notHost');
    t.do('t1', { type: 'setWolfGuard', rule: 'bounces' });
    expect(t.view('t2').wolfGuard).toBe('bounces');
    expect(() => parseMessage('{"type":"setWolfGuard","rule":"x"}')).toThrow('badRequest');
    expect(parseMessage('{"type":"setWolfGuard","rule":"bounces"}')).toMatchObject({ rule: 'bounces' });
  });

  it('only matters where the Hidden Wolf can learn to guard and somebody can poison', () => {
    const has = (id: string) => wolfCanGuard(findBoard(id)!);
    expect([has('mirror'), has('beauty'), has('merchant'), has('custom:wolf2-hiddenWolf1-guard1-villager4')]).toEqual([true, false, false, false]);
    expect(has(customId({ wolf: 2, hiddenWolf: 1, witch: 1, guard: 1, villager: 4 }))).toBe(true);
    expect(rulesOf({ ...Table.start('classic', 12, 5).s, wolfGuard: 'bounces' })).toEqual({});
  });

  it('says in the review that the poison came back, and tells nobody during the game', () => {
    const { t, witch } = poisoned('bounces');
    const { state } = t.s.game!;
    expect(state.log.some((e) => e.type === 'bounced')).toBe(true);
    for (const token of t.tokens) expect(JSON.stringify(t.view(token))).not.toContain('bounced');
    const review = { events: state.log, players: state.players.map((p) => ({ roles: [p.role] })) } as never;
    const seat = t.seat(witch);
    expect(linesOf(review, { night: 2 }, 'zh').find((x) => x.text.includes('弹回'))!.who).toContain(String(seat));
  });

  it('is in the guide of the room', () => {
    for (const rule of WOLF_GUARD) for (const lang of ['zh', 'en'] as const) {
      expect(boardRules(findBoard('mirror')!, { wolfGuard: rule, speakingFrom: 'sheriff' }).map((x) => x.text[lang]).join()).toContain(wolfGuardRules[rule].text[lang]);
    }
    expect(boardRules(findBoard('classic')!).map((x) => x.title.zh)).not.toContain('机械守卫和毒药');
  });
});
