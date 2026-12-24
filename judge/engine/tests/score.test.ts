// 计分，按 12 月 22 日的规则
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mvp, newGame, score } from './api.ts';
import { Table } from './helpers.ts';

/** 只看某个人除胜负分以外的明细 */
const extras = (t: Table, seat: number) => {
  t.s = { ...t.s, phase: { kind: 'ended' } }; // 直接看当前为止的明细
  return score(t.s)[seat - 1].items.filter((x) => x.key !== 'win' && x.key !== 'lose').map((x) => [x.key, x.points, x.target]);
};

test('胜利方每人 +3，失败方每人 -3，不论是否出局；没结束没有分', () => {
  const t = new Table('classic', { dead: [9, 10, 12, 2] }).toSpeech();
  assert.deepEqual(score(t.s), []);
  t.next().next(); // 无人投票，入夜
  t.to('witch').do({ type: 'poison', seat: 6, target: 4 }).dawn();
  while (t.kind !== 'ended') t.next();
  const all = score(t.s);
  assert.deepEqual([all[1].total, all[3].total, all[8].total], [3, -3, -3]);
  assert.equal(all[5].total, 3.5); // 女巫毒到狼
});
test('好人投出狼 +0.5，投出好人 -0.5；狼人投谁都不加不扣；没投出去不算', () => {
  const wolf = new Table('classic').toSpeech().next().votes({ 4: [1, 2, 3, 9], 5: [6] }).next();
  assert.deepEqual(extras(wolf, 2), [['voteEnemy', 0.5, 4]]);
  assert.deepEqual(extras(wolf, 9), []);
  assert.deepEqual(extras(wolf, 6), []);
  const good = new Table('classic').toSpeech().next().votes({ 5: [1, 2, 9, 10] }).next();
  assert.deepEqual([extras(good, 2), extras(good, 9)], [[['voteGood', -0.5, 5]], []]);
  // 白痴翻牌没出局，不算
  assert.deepEqual(extras(new Table('classic').toSpeech().exile(1), 2), []);
});
test('平票再投：只看决定放逐的那一轮', () => {
  const t = new Table('classic').toSpeech().next().votes({ 4: [2], 5: [3] }).next().next().votes({ 4: [3] }).next();
  assert.deepEqual([extras(t, 2), extras(t, 3)], [[], [['voteEnemy', 0.5, 4]]]);
});
test('守卫挡住狼刀 +0.5，女巫救人不加不扣；奶死好人两人各 -0.5，奶死狼两人各 +0.5；救了狼不加不扣；毒到好人 -0.5', () => {
  const run = (guard: number | null, save: boolean, target = 5) => {
    const t = new Table('beauty');
    if (guard) t.do({ type: 'guard', seat: 3, target: guard });
    t.knife(target).to('witch');
    if (save) t.do({ type: 'save', seat: 2, target });
    return t.dawn();
  };
  assert.deepEqual(extras(run(5, false), 3), [['skillGood', 0.5, 5]]);
  assert.deepEqual(extras(run(6, false), 3), []);
  const saved = run(null, true);
  assert.deepEqual([saved.alive(5), extras(saved, 2)], [true, []]);
  const both = run(5, true);
  assert.deepEqual([extras(both, 2), extras(both, 3)], [[['skillBad', -0.5, 5]], [['skillBad', -0.5, 5]]]);
  const wolf = run(9, true, 9);
  assert.deepEqual([extras(wolf, 2), extras(wolf, 3)], [[['skillGood', 0.5, 9]], [['skillGood', 0.5, 9]]]);
  // 板子关掉奶死：又守又救就不死，只有守卫加分
  const off = new Table('beauty', { rules: { guardSaveClash: false } }).do({ type: 'guard', seat: 3, target: 5 }).knife(5).to('witch');
  off.do({ type: 'save', seat: 2, target: 5 }).dawn();
  assert.deepEqual([off.alive(5), extras(off, 2), extras(off, 3)], [true, [], [['skillGood', 0.5, 5]]]);
  assert.deepEqual([extras(run(null, true, 9), 2), extras(run(9, false, 9), 3)], [[], []]);
  const poison = new Table('beauty').to('witch').do({ type: 'poison', seat: 2, target: 5 }).dawn();
  assert.deepEqual(extras(poison, 2), [['skillBad', -0.5, 5]]);
});
test('猎人、骑士、侦探、警犬、舞者', () => {
  const shot = new Table('classic').toSpeech().next().votes({ 3: [1, 2, 5] }).next().do({ type: 'shoot', seat: 3, target: 4 });
  assert.deepEqual(extras(shot, 3), [['skillGood', 0.5, 4]]);
  const duel = (target: number) => extras(new Table('beauty').toSpeech().do({ type: 'duel', seat: 4, target }), 4);
  assert.deepEqual([duel(9), duel(5)], [[['skillGood', 0.5, 9]], [['skillBad', -0.5, 4]]]);
  const accused = new Table('detective').toSpeech().do({ type: 'investigate', seat: 1 }).next().do({ type: 'accuse', seat: 1, target: 5 }).sleep();
  accused.to('dog').do({ type: 'bite', seat: 2, target: 9 }).dawn();
  assert.deepEqual(extras(accused, 2), [['skillGood', 0.5, 9]]);
  assert.deepEqual(extras(accused, 1), [['skillBad', -0.5, 5]]);
  const pool = (targets: number[], knife: number | null) =>
    extras(new Table('dance').toSpeech().next().next().to('dancer').do({ type: 'dance', seat: 4, targets }).knife(knife).dawn(), 4);
  assert.deepEqual(pool([5, 6, 9], null), [['skillGood', 0.5, 9]]);
  assert.deepEqual(pool([4, 5, 6], 5), [['skillGood', 0.5, 5]]);
});
test('狼人第一天当选警长 +0.5；第二天当选、好人当选都不加', () => {
  assert.deepEqual(extras(new Table('classic').dawn().signup(4), 4), [['wolfSheriff', 0.5, undefined]]);
  assert.deepEqual(extras(new Table('classic').dawn().signup(5), 5), []);
  const later = new Table('classic').dawn().signup(4, 9, 5).do({ type: 'selfDestruct', seat: 9 }).sleep().dawn().do({ type: 'withdraw', seat: 5 });
  assert.equal(later.s.sheriff, 4);
  assert.deepEqual(extras(later, 4), []);
});
test('功能狼被神职克制 -0.5：狼王被毒、狼美人被决斗、怪盗没顶盾就被毒', () => {
  const king = new Table('wolfKing').to('witch').do({ type: 'poison', seat: 2, target: 12 }).dawn();
  assert.deepEqual(extras(king, 12), [['wolfCountered', -0.5, 2]]);
  const beauty = () => new Table('beauty').to('wolfBeauty').do({ type: 'charm', seat: 12, target: 5 });
  assert.deepEqual(extras(beauty().toSpeech().do({ type: 'duel', seat: 4, target: 12 }), 12), [['wolfCountered', -0.5, 4]]);
  // 被毒但带走了好人：功能发挥了作用，还加分；毒她的女巫只算毒到狼
  const taken = beauty().to('witch').do({ type: 'poison', seat: 2, target: 12 }).dawn();
  assert.deepEqual([extras(taken, 12), extras(taken, 2)], [[['charmGood', 0.5, 5]], [['skillGood', 0.5, 12]]]);
  const wolfTaken = new Table('beauty').to('wolfBeauty').do({ type: 'charm', seat: 12, target: 9 }).toSpeech().exile(12);
  assert.deepEqual(extras(wolfTaken, 12), []);
  const phantom = new Table('detective').to('witch').do({ type: 'poison', seat: 3, target: 12 }).dawn();
  assert.deepEqual(extras(phantom, 12), [['wolfCountered', -0.5, 3]]);
  // 普通狼人，以及被投票放逐的功能狼，不扣
  assert.deepEqual(extras(new Table('wolfKing').to('witch').do({ type: 'poison', seat: 2, target: 9 }).dawn(), 9), []);
  assert.deepEqual(extras(new Table('wolfKing').toSpeech().exile(12), 12), []);
});
test('孤独少女崇拜狼人：投票不加不扣', () => {
  const run = (idol: number) => new Table('classicMixed').do({ type: 'worship', seat: 8, target: idol }).toSpeech().exile(5);
  assert.deepEqual([extras(run(4), 8), extras(run(2), 8)], [[], [['voteGood', -0.5, 5]]]);
});
test('预言家：第一天拿警徽 +0.5，第一天被放逐 -0.5，以后每多活一天 +0.5；投狼不加，投好人照扣', () => {
  const keys = (t: Table, seat: number) => extras(t, seat).map((x) => x[0]);
  // classic 的 11 号是预言家
  assert.deepEqual(keys(new Table('classic').dawn().signup(11), 11), ['seerSheriff']);
  assert.deepEqual(keys(new Table('classic').toSpeech().exile(11), 11), ['voteGood', 'seerExiled']);
  const wolf = new Table('classic').toSpeech().next().votes({ 4: [11, 2] }).next();
  assert.deepEqual([keys(wolf, 11), keys(wolf, 2)], [[], ['voteEnemy']]);
  const day = (t: Table) => t.toSpeech().next().next();
  assert.deepEqual(keys(day(day(day(new Table('classic')))), 11), ['seerSurvived', 'seerSurvived']);
  // 第二夜被刀：第二天不算活过
  assert.deepEqual(keys(day(new Table('classic')).knife(11).dawn(), 11), []);
  // 灯影预言家（5 号）不适用
  assert.deepEqual(keys(day(day(new Table('lampSeer'))), 5), []);
  assert.deepEqual(keys(day(day(new Table('lampSeer'))), 1), ['seerSurvived']);
});
test('孤独少女跟随狼：被放逐 +0.5，被刀 -0.5；跟随好人没有', () => {
  const start = (idol: number) => new Table('classicMixed').do({ type: 'worship', seat: 8, target: idol });
  const end = (idol: number) => [extras(start(idol).toSpeech().exile(8), 8), extras(start(idol).knife(8).dawn(), 8)].map((x) => x.map((y) => y[0]));
  assert.deepEqual(end(4), [['followerExiled'], ['followerKnifed']]);
  assert.deepEqual(end(2), [['voteGood'], []]);
});
test('分值由板子决定；写错不能开局；得分可以直接给 MVP 用', () => {
  const roles = ['seer', 'villager', 'wolf'];
  assert.equal(newGame({ board: { roles, points: { win: 5 } }, seed: 1 }).points.win, 5);
  assert.throws(() => newGame({ board: { roles, points: { wim: 5 } }, seed: 1 }), { code: 'badBoard' });
  const t = new Table('classic', { dead: [9, 10, 12] }).toSpeech().next().votes({ 4: [1, 2] }).next();
  const total = Object.fromEntries(score(t.s).map((x) => [x.seat, x.total]));
  assert.deepEqual([total[1], total[2]], [Math.max(...Object.values(total)), total[1]]);
  assert.deepEqual(mvp(t.s.winners, total), []);
  assert.deepEqual(mvp(t.s.winners, { ...total, 2: total[2] + 0.5 }), [2]);
});
