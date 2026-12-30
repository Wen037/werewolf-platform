// 谍影重重：只看到下家的身份，从白天开始，夜里自己判断要不要睁眼
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engine, OPEN_EYES, type StepId } from './api.ts';
import { Table } from './helpers.ts';

// 神 1–3（预言家、女巫、猎人），民 4–6，狼 7–9
const open = (t: Table, seat: number, step: StepId) => t.to(step).do({ type: OPEN_EYES, seat });
/** 发言完把 target 放逐，进入夜里 */
const day = (t: Table, target: number) => t.exile(target).sleep();
const start = () => new Table('guessRoles');

test('从白天开始：先发言、投票，然后才是第一夜', () => {
  const t = start();
  assert.equal(t.s.round, 0);
  assert.deepEqual(t.s.phase, { kind: 'speech' });
  assert.notEqual(t.s.speaking, null);
  t.exile(4).sleep();
  assert.equal(t.s.round, 1);
  assert.equal(t.last('exiled')!.day, 0);
  t.toSpeech();
  assert.deepEqual(t.s.phase, { kind: 'speech' });
});

test('每个人看到下家的身份，看不到自己的；最后一个人看到 1 号', () => {
  const { s } = start();
  assert.deepEqual(engine.neighbour(s, 1), { seat: 2, role: 'witch' });
  assert.deepEqual(engine.neighbour(s, 9), { seat: 1, role: 'seer' });
  assert.deepEqual(engine.hand(s, 1), { cards: [], lost: [], combos: [] });
  assert.equal(engine.neighbour(new Table('classic').s, 1), null);
});

test('睁对了马上有技能，以后每晚照常行动，也看得到自己的身份', () => {
  const t = day(start(), 4);
  open(t, 1, 'seer').do({ type: 'check', seat: 1, target: 9 });
  assert.equal(t.last('check')!.result, 'wolf');
  assert.deepEqual(engine.hand(t.s, 1).cards.map((c) => c.role), ['seer']);
  day(t.toSpeech(), 5).to('seer');
  assert.equal(engine.mayOpen(t.s, 1), false);
  t.do({ type: 'check', seat: 1, target: 8 });
});

test('睁错了当晚出局，解药也救不了；一局只能睁一次', () => {
  const t = day(start(), 4);
  open(t, 5, 'wolves').rejects({ type: OPEN_EYES, seat: 5 }, 'alreadyDone');
  assert.equal(t.info(5), null);
  open(t, 2, 'witch');
  assert.deepEqual(t.info(2)!.knives, []);
  t.toSpeech();
  assert.equal(t.alive(5), false);
  assert.deepEqual(t.causes(5), ['misjudged']);
});

test('睁错了当晚还能被选：可以刀、可以毒、可以查到真实身份；死因是睁错，刀和毒不改变结果', () => {
  const t = day(start(), 4);
  open(t, 5, 'wolves');
  open(t, 3, 'wolves');
  open(t, 7, 'wolves').do({ type: 'wolfVote', seat: 7, target: 3 });
  open(t, 2, 'witch');
  assert.deepEqual(t.info(2)!.knives, [3]);
  t.do({ type: 'poison', seat: 2, target: 5 });
  open(t, 1, 'seer').do({ type: 'check', seat: 1, target: 5 });
  assert.equal(t.last('check')!.result, 'good');
  t.dawn();
  assert.deepEqual([5, 3].map((x) => t.alive(x)), [false, false]);
  assert.deepEqual([5, 3].map((x) => t.causes(x)[0]), ['misjudged', 'misjudged']);
});

test('不睁眼没有技能，但还是可能被刀', () => {
  const t = day(start(), 4).to('seer');
  t.rejects({ type: 'check', seat: 1, target: 9 }, 'notYourTurn');
  const u = day(start(), 4).to('wolves');
  u.rejects({ type: 'wolfVote', seat: 7, target: 1 }, 'notYourTurn');
  open(u, 7, 'wolves').do({ type: 'wolfVote', seat: 7, target: 1 });
  assert.deepEqual(u.info(7)!.teammates, [7]); // 没有睁眼的狼人不告诉他
  open(u, 8, 'wolves');
  assert.deepEqual(u.info(7)!.teammates, [7, 8]);
  u.do({ type: 'wolfVote', seat: 8, target: 1 }).toSpeech();
  assert.equal(u.alive(1), false);
});

test('预言家只看到好人或狼人，按被查的人自己的身份算，不管那个人知不知道', () => {
  const t = day(start().assign(9, 'wolfKing'), 4);
  open(t, 1, 'seer').do({ type: 'check', seat: 1, target: 9 });
  assert.equal(t.last('check')!.result, 'wolf');
  day(t.toSpeech(), 5).to('seer').do({ type: 'check', seat: 1, target: 3 });
  assert.equal(t.last('check')!.result, 'good');
});

test('女巫第一夜也不能自救', () => {
  const t = day(start(), 4);
  open(t, 7, 'wolves').do({ type: 'wolfVote', seat: 7, target: 2 });
  open(t, 2, 'witch');
  assert.deepEqual(t.info(2)!.knives, [2]);
  assert.throws(() => t.do({ type: 'save', seat: 2, target: 2 }));
  assert.equal(t.toSpeech().alive(2), false);
});

test('没有狼人睁对眼，就没有刀', () => {
  const t = day(start(), 4).toSpeech();
  assert.equal(t.s.players.filter((p) => p.alive).length, 8);
});

test('猎人睁对眼以后才能开枪，狼人睁对眼以后才能自爆', () => {
  const t = start().exile(3);
  assert.equal(t.kind, 'skills');
  t.rejects({ type: 'shoot', seat: 3, target: 7 }, 'noSkill');
  const u = day(start(), 4);
  open(open(u, 7, 'wolves'), 3, 'hunter').toSpeech();
  u.rejects({ type: 'selfDestruct', seat: 8 }, 'noSkill');
  u.exile(3).do({ type: 'shoot', seat: 3, target: 8 });
  assert.equal(u.alive(8), false);
});

test('第一天放逐也能分出胜负：神全部出局，狼人赢', () => {
  const t = new Table('guessRoles', { dead: [1, 2] }).exile(3);
  while (t.kind !== 'ended') t.next();
  assert.equal(t.s.winner, 'wolf');
});

test('预言家第一天被放逐，得分记在第一天', () => {
  const t = new Table('guessRoles', { dead: [2, 3] }).exile(1);
  while (t.kind !== 'ended') t.next();
  assert.ok(engine.score(t.s).find((x) => x.seat === 1)!.items.some((x) => x.key === 'seerExiled'));
});

test('按行动顺序：最后一民先猜错、最后一狼后中毒，狼人赢；毒在前面，好人赢', () => {
  const ending = (step: StepId) => {
    const t = day(new Table('guessRoles', { dead: [5, 8, 9] }), 4);
    if (step === 'wolves') open(t, 6, step);
    open(t, 7, 'wolves');
    if (step === 'witch') open(t, 6, step);
    open(t, 2, 'witch').do({ type: 'poison', seat: 2, target: 7 });
    if (step === 'hunter' || step === 'seer') open(t, 6, step);
    t.dawn();
    assert.deepEqual(t.last('nightSettled')!.dead, [{ seat: 6, causes: ['misjudged'] }, { seat: 7, causes: ['poison'] }]);
    return t.s.winner;
  };
  assert.deepEqual((['wolves', 'witch', 'hunter', 'seer'] as const).map(ending), ['wolf', 'wolf', 'good', 'good']);
});
test('先中刀再猜错：刀先算，只出局一次', () => {
  const t = day(start(), 4);
  open(t, 7, 'wolves').do({ type: 'wolfVote', seat: 7, target: 5 });
  open(t, 5, 'witch').dawn();
  assert.deepEqual(t.last('nightSettled')!.dead, [{ seat: 5, causes: ['knife', 'misjudged'] }]);
});

// 狼 1、狼美人 1、梦魇 1
const kinds = () => day(new Table('guessRoles').assign(8, 'wolfBeauty').assign(9, 'nightmare'), 4);
test('狼人不用猜是哪一种：狼人那一步睁眼都算对，好人还是错；自己单独的步骤不问', () => {
  const t = kinds();
  for (const seat of [7, 8, 9, 5]) open(t, seat, 'wolves');
  assert.deepEqual([7, 8, 9, 5].map((x) => t.s.players[x - 1].opened!.right), [true, true, true, false]);
  assert.deepEqual(engine.hand(t.s, 8).cards.map((c) => c.role), ['wolfBeauty']);
});
test('没猜对的狼美人可以被刀，猜对了就不能', () => {
  const t = kinds();
  open(t, 7, 'wolves').do({ type: 'wolfVote', seat: 7, target: 8 });
  const u = kinds();
  open(u, 8, 'wolves');
  open(u, 7, 'wolves').rejects({ type: 'wolfVote', seat: 7, target: 8 }, 'cannotKnifeBeauty');
});

/** 换了身份，夜里的步骤也要跟着换 */
const withSteps = (t: Table) => {
  t.s.steps = ['hiddenWolf', 'gargoyle', 'wolves', 'witch', 'hunter', 'seer', 'ravenClaw'];
  return day(t, 4);
};
test('石像鬼、觉醒隐狼、狼鸦之爪猜对了和狼队一起刀，下一夜起用自己的技能', () => {
  const t = withSteps(new Table('guessRoles').assign(7, 'gargoyle').assign(8, 'hiddenWolf').assign(9, 'ravenClaw'));
  t.to('gargoyle').rejects({ type: OPEN_EYES, seat: 7 }, 'notYourTurn');
  for (const seat of [7, 8, 9]) open(t, seat, 'wolves');
  assert.deepEqual(t.info(7)!.teammates, [7, 8, 9]);
  for (const seat of [7, 8, 9]) t.do({ type: 'wolfVote', seat, target: 5 }).rejects({ type: 'knife', seat, target: 6 }, 'noSkill');
  t.dawn();
  assert.deepEqual([t.alive(5), t.last('nightSettled')!.dead], [false, [{ seat: 5, causes: ['knife'] }]]);
  day(t.toSpeech(), 8).to('gargoyle').do({ type: 'check', seat: 7, target: 1 });
  // 只剩两只狼，狼鸦之爪得到一次爪击，照样只刀一次
  t.to('wolves').do({ type: 'wolfVote', seat: 9, target: 1 }).to('ravenClaw').do({ type: 'ravenClaw', seat: 9, target: 2 }).dawn();
  assert.deepEqual(t.last('nightSettled')!.dead, [{ seat: 1, causes: ['knife'] }, { seat: 2, causes: ['clawed'] }]);
});
test('觉醒隐狼猜对后，下一夜可以模仿', () => {
  const t = withSteps(new Table('guessRoles').assign(8, 'hiddenWolf'));
  open(t, 8, 'wolves');
  day(t.toSpeech(), 7).to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 2 });
  t.to('wolves').do({ type: 'wolfVote', seat: 8, target: 5 }).dawn();
  assert.equal(t.alive(5), false);
});

test('没猜对的咒狐会被刀死、舞者会被毒死；猜对了就不会', () => {
  const played = (right: boolean) => {
    const t = new Table('guessRoles').assign(4, 'curseFox').assign(5, 'dancer');
    t.s.steps = ['dancer', 'wolves', 'witch', 'curseFox'];
    day(t, 1);
    if (right) open(t, 5, 'dancer');
    open(t, 7, 'wolves').do({ type: 'wolfVote', seat: 7, target: 4 });
    open(t, 2, 'witch').do({ type: 'poison', seat: 2, target: 5 });
    if (right) open(t, 4, 'curseFox');
    t.dawn();
    return [t.alive(4), t.alive(5)];
  };
  assert.deepEqual([played(false), played(true)], [[false, false], [true, true]]);
});
test('熊猜对以前不咆哮', () => {
  const omen = (right: boolean) => {
    const t = new Table('guessRoles').assign(6, 'bear');
    t.s.steps = ['wolves', 'bear'];
    day(t, 1);
    if (right) open(t, 6, 'bear');
    return t.dawn().last('roar')!.yes;
  };
  assert.deepEqual([omen(false), omen(true)], [false, true]);
});
