import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Table } from './helpers.ts';

// mirror：1 魔镜 2 女巫 3 猎人 4 守卫，5–8 民，9–11 狼，12 觉醒隐狼。第一夜模仿守卫，第二夜守人
const night2 = (wolfGuard?: string) => new Table('mirror', { rules: wolfGuard ? { wolfGuard } : undefined })
  .to('hiddenWolf').do({ type: 'mimic', seat: 12, target: 4 }).toSpeech().next().next().to('hiddenWolf');
const night = (rule: string | undefined, guarded: number, poisoned: number, knife: number | null = null) =>
  night2(rule).do({ type: 'guard', seat: 12, target: guarded }).knife(knife).to('witch').do({ type: 'poison', seat: 2, target: poisoned }).dawn();
const alive = (t: Table) => [t.alive(5), t.alive(2)];

test('盾毒（默认）：守住的人没事，女巫也没事；没守住的人照样被毒死', () => {
  for (const rule of [undefined, 'blocks']) {
    assert.deepEqual(alive(night(rule, 5, 5)), [true, true]);
    assert.deepEqual(alive(night(rule, 6, 5)), [false, true]);
  }
});
test('弹毒：守住的人没事，女巫出局，死因是毒；没守住的人照样被毒死', () => {
  const t = night('bounces', 5, 5);
  assert.deepEqual([alive(t), t.causes(2)], [[true, false], ['poison']]);
  const { by, target } = t.last('bounced')!;
  assert.deepEqual([by, target], [2, 5]);
  assert.deepEqual(alive(night('bounces', 6, 5)), [false, true]);
});
test('弹毒：狼刀照样挡得住，不会弹；女巫已经中刀，两个死因都记', () => {
  const knifed = night2('bounces').do({ type: 'guard', seat: 12, target: 5 }).knife(5).dawn();
  assert.deepEqual(knifed.last('nightSettled')!.dead, []);
  assert.deepEqual(alive(night('bounces', 5, 5, 5)), [true, false]);
  assert.deepEqual(night('bounces', 5, 5, 2).causes(2), ['knife', 'poison']);
});
test('女巫毒自己又被守住：弹回来的毒也挡得住，不会一直弹', () => {
  assert.equal(night('bounces', 2, 2).alive(2), true);
});
test('普通守卫不受影响：一直挡不住毒，也不弹', () => {
  for (const wolfGuard of ['blocks', 'bounces']) {
    const t = new Table('mirror', { rules: { wolfGuard } }).to('guard').do({ type: 'guard', seat: 4, target: 5 }).to('witch').do({ type: 'poison', seat: 2, target: 5 }).dawn();
    assert.deepEqual(alive(t), [false, true]);
  }
});
