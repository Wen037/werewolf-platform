import { expect, test } from 'vitest';
import { engine, type BoardId } from '../engine/src/index.ts';
import { boards, findBoard, roles } from '../shared/boards.ts';
import { engineBoard } from '../worker/board.ts';
import { boardIntros, boardRules, introOf, pointsOf, rolePoints } from '../src/guide-text.ts';

test('every board and every role is in the guide, in both languages', () => {
  expect(Object.keys(boardIntros).sort()).toEqual(boards.map((b) => b.id).sort());
  expect(Object.keys(rolePoints).sort()).toEqual(Object.keys(roles).sort());
  for (const x of [...Object.values(boardIntros), ...Object.values(rolePoints).flat()]) {
    expect(x.zh).toBeTruthy();
    expect(x.en).toBeTruthy();
  }
});

test('custom boards with two cards each are explained like the preset', () => {
  const board = findBoard('custom:two:wolf3-seer1-villager14')!;
  expect(introOf(board)!.zh).toContain('每人两张牌');
  expect(boardRules(board)[0]).toEqual(boardRules(findBoard('dualIdentity')!)[0]);
  expect(introOf(findBoard('custom:wolf3-seer1-villager4')!)).toBeUndefined();
});

test('lines about another role point to roles that exist', () => {
  for (const x of Object.values(rolePoints).flat()) for (const r of x.with ?? []) expect(roles, r).toHaveProperty(r);
});

test('a line about another role only shows when that role is there', () => {
  const line = '被骑士决斗出局时不能带人。';
  expect(pointsOf('wolfKing', findBoard('lampSeer')!, 'zh', {})).toContain(line);
  expect(pointsOf('wolfKing', findBoard('wolfKing')!, 'zh', {})).not.toContain(line);
});

test('the guide says what the engine does with the badge', () => {
  for (const b of [...boards, findBoard('custom:wolf3-seer1-villager4')!]) {
    const { rules } = engine.newGame({ board: engineBoard(b.id) as BoardId, seed: 1 });
    const text = boardRules(b).at(-1)!.text.zh;
    if (!rules.sheriff) {
      expect(boardRules(b).map((x) => x.text.zh).join(''), b.id).toContain('没有警长');
      continue;
    }
    expect(text, b.id).toContain(rules.badgeLostAtSelfDestruct === 2 ? '两次' : '一次');
    expect(text, b.id).toContain(`${rules.sheriffVotes} 票`);
  }
});
