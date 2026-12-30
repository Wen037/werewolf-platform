import { describe, expect, it } from 'vitest';
import { boardProblem, customId, findBoard } from '../shared/boards.ts';
import { renamed } from '../worker/renamed.ts';
import { migrate } from '../worker/room-state.ts';
import { Table } from './table.ts';

const begin = () => {
  const t = Table.start('mechArmor', 15, 3);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  return t;
};

it('calls the Hidden Wolf before the Armor Wolf, and tells each what they learned and nobody else', () => {
  const t = begin();
  const [hidden, armor, crow] = [t.who('hiddenWolf'), t.who('armorWolf'), t.who('crow')];
  t.waitFor('hiddenWolf');
  expect(t.turn(armor)).toBeNull();
  t.do(hidden, { type: 'move', skill: 'mimic', targets: [t.seat(crow)] });
  t.waitFor('armorWolf');
  expect(t.turn(hidden)).toBeNull();
  t.do(armor, { type: 'move', skill: 'mimic', targets: [t.seat(hidden)] });
  for (const x of t.tokens) expect(t.view(x).game!.me!.mimic).toBe(x === hidden || x === armor ? 'crow' : null);
  expect(t.s.game!.state.players[t.seat(armor) - 1]!.disguise).toBe('crow');
});

it('a wolf who copies one that has learned nothing is told Werewolf, not Armor Wolf', () => {
  const t = begin();
  const [hidden, armor] = [t.who('hiddenWolf'), t.who('armorWolf')];
  t.waitFor('hiddenWolf');
  t.do(hidden, { type: 'move', skill: 'mimic', targets: [t.seat(armor)] });
  expect(t.s.game!.state.log.findLast((e) => e.type === 'mimic')).toMatchObject({ result: 'wolf' });
  expect(JSON.stringify(t.view(hidden).game!.me)).not.toContain('armorWolf');
});

describe('what was stored while the Hidden Wolf of this board was called mechWolf', () => {
  const old = <T>(x: T): T => JSON.parse(JSON.stringify(x).replaceAll('hiddenWolf', 'mechWolf'));

  it('a room goes on with its game', () => {
    const t = begin();
    t.waitFor('hiddenWolf');
    t.do(t.who('hiddenWolf'), { type: 'move', skill: 'mimic', targets: [t.seat(t.who('crow'))] });
    t.waitFor('armorWolf');
    const now = JSON.parse(JSON.stringify(t.s));
    expect(migrate(old(now))).toEqual(now);
    expect(migrate(t.s)).toBe(t.s);
  });

  it('a custom board becomes one with the Hidden Wolf, for as many players', () => {
    const rest = { seer: 1, villager: 5 };
    for (const mode of ['usual', 'guess'] as const) {
      const id = customId({ ...rest, wolf: 2, hiddenWolf: 1, armorWolf: 1 }, mode);
      expect(renamed(old(id))).toBe(id);
      for (const wolf of [2, 0]) {
        const both = customId({ ...rest, wolf, wolfKing: 1, hiddenWolf: 1 }, mode).replace('hiddenWolf1', 'hiddenWolf1-mechWolf1');
        const board = findBoard(renamed(both))!;
        expect(board.roles).toEqual({ ...rest, wolf: wolf + 1, wolfKing: 1, hiddenWolf: 1 });
        expect(boardProblem(board)).toBeNull();
      }
    }
  });

  it('a game with both cannot go on, but the people keep their seats', () => {
    const { s } = begin();
    const saved = { ...s, board: 'custom:wolf2-hiddenWolf1-mechWolf1-seer1-villager5' };
    expect(migrate(saved)).toEqual({ ...s, board: 'custom:wolf3-hiddenWolf1-seer1-villager5', game: null });
  });
});
