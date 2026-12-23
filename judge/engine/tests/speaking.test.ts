// 发言顺序，按 12 月 22 日的规则
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Table } from './helpers.ts';

test('上警发言：从上警的人里随机一位开始，方向随机；结果可以指定，也可以重放', () => {
  const t = new Table('classic').dawn();
  for (const seat of [2, 5, 9]) t.do({ type: 'signup', seat, join: true });
  const run = (first: number, clockwise: boolean) => {
    const x = new Table('classic');
    x.s = t.s;
    return x.do({ type: 'next', speaking: { first, clockwise } }).s.speaking!.order;
  };
  assert.deepEqual([run(5, true), run(5, false)], [[5, 9, 2], [5, 2, 9]]);
  // 不同的种子，三个人都可能先发言，两个方向都会出现
  const seen = new Set<string>();
  for (let seed = 1; seed < 60; seed++) {
    const x = new Table('classic', { seed }).dawn().signup(2, 5, 9).s.speaking!;
    seen.add(`${x.order[0]}${x.clockwise}`);
  }
  assert.equal(seen.size, 6);
  const again = () => new Table('classic', { seed: 7 }).dawn().signup(2, 5, 9).s.speaking;
  assert.deepEqual(again(), again());
});
test('没有警长：从存活的人里随机一位开始；一天只定一次', () => {
  const t = new Table('beauty').knife(5).toSpeech();
  const { order, chosenBy } = t.s.speaking!;
  assert.deepEqual([[...order].sort((a, b) => a - b), chosenBy], [[1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12], null]);
  t.do({ type: 'duel', seat: 4, target: 6 }).next(); // 决斗到好人，骑士出局，继续发言
  assert.equal(t.kind, 'speech');
  assert.deepEqual(t.s.speaking!.order, order);
});
test('有警长：警长选左边或右边开始，自己最后发言；不选就随机一边', () => {
  const start = (seed: number) => new Table('classic', { seed, dead: [3, 4, 6, 7, 8, 9, 10] }).dawn().signup(5);
  const left = [11, 12, 1, 2, 5];
  const right = [2, 1, 12, 11, 5];
  const seen = new Set(Array.from({ length: 20 }, (_, i) => start(i).s.speaking!.order.join()));
  assert.deepEqual([...seen].sort(), [left.join(), right.join()].sort());
  const t = start(1).rejects({ type: 'direction', seat: 1, clockwise: false }, 'notNow').do({ type: 'direction', seat: 5, clockwise: false });
  assert.deepEqual(t.s.speaking!.order, right);
  t.rejects({ type: 'direction', seat: 5, clockwise: true }, 'notNow');
  assert.deepEqual(start(1).do({ type: 'direction', seat: 5, clockwise: true }).s.speaking!.order, left);
});
