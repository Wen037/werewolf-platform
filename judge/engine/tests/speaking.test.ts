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
/** classic：警长 5 号，昨晚这些人出局 */
const morning = (dead: number[], { sheriff = 5 as number | null, clockwise = true } = {}) => {
  const t = new Table('classic', { rules: { speakingFrom: 'dead' } }).knife(dead[0] ?? null);
  if (dead[1]) t.to('witch').do({ type: 'poison', seat: 6, target: dead[1] });
  t.dawn().signup(...(sheriff ? [sheriff] : []));
  while (t.kind === 'skills') t.next();
  return sheriff ? t.do({ type: 'direction', seat: sheriff, clockwise }) : t;
};
test('死左死右：昨晚一人出局，从死者旁边开始，警长最后发言', () => {
  assert.deepEqual(morning([8]).s.speaking!.order, [9, 10, 11, 12, 1, 2, 3, 4, 6, 7, 5]);
  assert.deepEqual(morning([8], { clockwise: false }).s.speaking!.order, [7, 6, 4, 3, 2, 1, 12, 11, 10, 9, 5]);
  // 死者的下一位就是警长：跳过他，他还是最后
  assert.deepEqual(morning([4]).s.speaking!.order, [6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 5]);
  assert.equal(morning([8]).s.speaking!.dead, 8);
});
test('死左死右：平安夜或两人出局，照警左警右', () => {
  for (const [dead, order] of [[[], [6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5]], [[8, 2], [6, 7, 9, 10, 11, 12, 1, 3, 4, 5]]]) {
    const { speaking } = morning(dead).s;
    assert.deepEqual([speaking!.order, speaking!.dead], [order, undefined]);
  }
});
test('死左死右：没有警长，一人出局时从死者随机一边开始，平安夜随机一人', () => {
  const { order, dead, clockwise, chosenBy } = morning([8], { sheriff: null }).s.speaking!;
  assert.deepEqual([order[0], dead, chosenBy], [clockwise ? 9 : 7, 8, null]);
  assert.equal(order.length, 11);
  assert.equal(morning([], { sheriff: null }).s.speaking!.dead, undefined);
});
test('死左死右：猎人夜里出局又开枪带走一人，仍然从猎人旁边开始', () => {
  const t = new Table('classic', { rules: { speakingFrom: 'dead' } }).knife(3).dawn().signup(5).do({ type: 'shoot', seat: 3, target: 4 });
  while (t.kind === 'skills') t.next();
  t.do({ type: 'direction', seat: 5, clockwise: true });
  assert.deepEqual([t.s.speaking!.dead, t.s.speaking!.order], [3, [6, 7, 8, 9, 10, 11, 12, 1, 2, 5]]);
});
test('死左死右：警长夜里出局移交警徽，从他旁边开始，新警长最后', () => {
  const t = new Table('classic', { rules: { speakingFrom: 'dead' } }).knife(5).dawn().signup(5).do({ type: 'badge', seat: 5, target: 7 });
  while (t.kind === 'skills') t.next();
  t.do({ type: 'direction', seat: 7, clockwise: true });
  assert.deepEqual(t.s.speaking!.order, [6, 8, 9, 10, 11, 12, 1, 2, 3, 4, 7]);
});
