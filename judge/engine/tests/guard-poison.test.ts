import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Table } from './helpers.ts';

// beauty：1 预 2 女巫 3 守卫 4 骑士，5–8 民，9–11 狼，12 狼美人
const night = (guardPoison: string | undefined, guarded: number, poisoned: number, knife: number | null = null) =>
  new Table('beauty', { rules: guardPoison ? { guardPoison } : undefined })
    .do({ type: 'guard', seat: 3, target: guarded }).knife(knife).to('witch').do({ type: 'poison', seat: 2, target: poisoned }).dawn();

test('默认：守护挡不住毒', () => {
  for (const rule of [undefined, 'kills']) assert.deepEqual([night(rule, 5, 5).alive(5), night(rule, 5, 5).alive(2)], [false, true]);
});
test('盾毒：守住的人没事，女巫也没事；没守住的人照样被毒死', () => {
  const t = night('blocks', 5, 5);
  assert.deepEqual([t.alive(5), t.alive(2)], [true, true]);
  assert.equal(night('blocks', 6, 5).alive(5), false);
});
test('弹毒：守住的人没事，女巫出局，死因是毒；没守住的人照样被毒死', () => {
  const t = night('bounces', 5, 5);
  assert.deepEqual([t.alive(5), t.alive(2), t.causes(2)], [true, false, ['poison']]);
  const { by, target } = t.last('bounced')!;
  assert.deepEqual([by, target], [2, 5]);
  assert.deepEqual([night('bounces', 6, 5).alive(5), night('bounces', 6, 5).alive(2)], [false, true]);
});
test('弹毒：同一晚又中刀又中毒，守住就都没事；女巫已经中刀，两个死因都记', () => {
  assert.equal(night('bounces', 5, 5, 5).alive(5), true);
  assert.deepEqual(night('bounces', 5, 5, 2).causes(2), ['knife', 'poison']);
});
test('狼刀不受影响：弹毒时守住中刀的人，没有人出局', () => {
  const t = new Table('beauty', { rules: { guardPoison: 'bounces' } }).do({ type: 'guard', seat: 3, target: 5 }).knife(5).dawn();
  assert.deepEqual(t.last('nightSettled')!.dead, []);
});
test('女巫毒自己又被守住：弹回来的毒守护也挡得住，不会一直弹', () => {
  assert.equal(night('bounces', 2, 2).alive(2), true);
});
test('觉醒隐狼模仿来的守护一直是盾毒', () => {
  for (const guardPoison of ['kills', 'blocks', 'bounces']) {
    const t = new Table('mirror', { rules: { guardPoison } }).do({ type: 'mimic', seat: 12, target: 4 }).toSpeech().next().next();
    t.do({ type: 'guard', seat: 12, target: 5 }).to('witch').do({ type: 'poison', seat: 2, target: 5 }).dawn();
    assert.deepEqual([t.alive(5), t.alive(2)], [true, true], guardPoison);
  }
});
test('奇迹商人送的守护和毒药也一样', () => {
  // merchant：2 女巫 3 守卫 4 商人
  const guard = new Table('merchant', { rules: { guardPoison: 'bounces' } }).to('merchant').do({ type: 'gift', seat: 4, target: 6, choice: 'guard' });
  guard.to('witch').do({ type: 'poison', seat: 2, target: 7 }).to('lucky').do({ type: 'guard', seat: 6, target: 7 }).dawn();
  assert.deepEqual([guard.alive(7), guard.alive(2)], [true, false]);
  const poison = new Table('merchant', { rules: { guardPoison: 'bounces' } }).to('merchant').do({ type: 'gift', seat: 4, target: 6, choice: 'poison' });
  poison.to('guard').do({ type: 'guard', seat: 3, target: 7 }).to('lucky').do({ type: 'poison', seat: 6, target: 7 }).dawn();
  assert.deepEqual([poison.alive(7), poison.alive(6)], [true, false]);
});
