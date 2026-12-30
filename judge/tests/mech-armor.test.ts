import { expect, it } from 'vitest';
import { customId, findBoard } from '../shared/boards.ts';
import { boardConfig } from '../worker/board.ts';
import { Table } from './table.ts';

const begin = () => {
  const t = Table.start('mechArmor', 15, 3);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  return t;
};

it('calls the Mech Wolf before the Armor Wolf, and tells each what they learned and nobody else', () => {
  const t = begin();
  const [mech, armor, crow] = [t.who('mechWolf'), t.who('armorWolf'), t.who('crow')];
  t.waitFor('mechWolf');
  expect(t.turn(armor)).toBeNull();
  t.do(mech, { type: 'move', skill: 'mimic', targets: [t.seat(crow)] });
  t.waitFor('armorWolf');
  expect(t.turn(mech)).toBeNull();
  t.do(armor, { type: 'move', skill: 'mimic', targets: [t.seat(mech)] });
  for (const x of t.tokens) expect(t.view(x).game!.me!.mimic).toBe(x === mech || x === armor ? 'crow' : null);
  expect(t.s.game!.state.players[t.seat(armor) - 1]!.disguise).toBe('crow');
});

it('a wolf who copies one that has learned nothing is told Werewolf, not Armor Wolf', () => {
  const t = begin();
  const [mech, armor] = [t.who('mechWolf'), t.who('armorWolf')];
  t.waitFor('mechWolf');
  t.do(mech, { type: 'move', skill: 'mimic', targets: [t.seat(armor)] });
  expect(t.s.game!.state.log.findLast((e) => e.type === 'mimic')).toMatchObject({ result: 'wolf' });
  expect(JSON.stringify(t.view(mech).game!.me)).not.toContain('armorWolf');
});

it('two dreams in one night only add up where one of these wolves plays', () => {
  const rule = (counts: Record<string, number>) => boardConfig(customId(counts)).rules?.dreamsAddUp;
  const rest = { wolf: 2, dreamer: 1, villager: 5 };
  expect([rule({ ...rest, mechWolf: 1 }), rule({ ...rest, armorWolf: 1 }), rule({ ...rest, hiddenWolf: 1 })]).toEqual([true, true, undefined]);
  expect(boardConfig('mechArmor').rules?.dreamsAddUp).toBe(true);
  expect(findBoard('mechArmor')!.players).toBe(15);
});
