// 《游戏规则说明书》的 28 条用例和示例对局 E2E01
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addLike, mvp, RuleError } from './api.ts';
import { engine } from './api.ts';
import { Table } from './helpers.ts';

const day1 = () => new Table('classic').dawn();

test('TC01 退水后不能再被投票', () => {
  const t = day1().signup(1, 2, 3).do({ type: 'withdraw', seat: 1 }).next();
  t.rejects({ type: 'vote', seat: 5, target: 1 }, 'badTarget');
});
test('TC02 得票最多者当选', () => {
  const t = day1().signup(1, 2).next().votes({ 1: [3, 5], 2: [6] }).next();
  assert.equal(t.s.sheriff, 1);
});
test('TC03 平票只在平票者之间再投', () => {
  const t = day1().signup(1, 2, 3).next().votes({ 1: [5], 2: [6] }).next();
  assert.deepEqual(t.s.election.candidates, [1, 2]);
  t.next().rejects({ type: 'vote', seat: 5, target: 3 }, 'badTarget');
});
test('TC04 再次平票警徽流失', () => {
  const t = day1().signup(1, 2).next().votes({ 1: [5], 2: [6] }).next().next().votes({ 1: [5], 2: [6] }).next();
  assert.equal(t.s.sheriff, null);
  assert.equal(t.s.badgeLost, true);
});
test('TC05 首次自爆立即入夜，第二天继续竞选', () => {
  const t = day1().signup(1, 2, 4).do({ type: 'selfDestruct', seat: 4 }).sleep();
  assert.equal(t.s.round, 2);
  t.dawn();
  assert.equal(t.kind, 'campaign');
  assert.deepEqual(t.s.election.candidates, [1, 2]);
});
test('TC06 继续竞选时再自爆，警徽流失并入夜', () => {
  const t = day1().signup(1, 2, 4).do({ type: 'selfDestruct', seat: 4 }).sleep().dawn();
  t.do({ type: 'selfDestruct', seat: 9 }).sleep();
  assert.equal(t.s.badgeLost, true);
  assert.equal(t.s.round, 3);
});
test('TC07 丘比特板子首次自爆就吞警徽', () => {
  const t = new Table('classic', { rules: { badgeLostAtSelfDestruct: 1 } }).dawn().signup(1, 2, 4);
  t.do({ type: 'selfDestruct', seat: 4 }).sleep();
  assert.equal(t.s.badgeLost, true);
});
test('TC08 两名候选人中一人自爆，另一人立即当选再入夜', () => {
  const t = day1().signup(2, 4).do({ type: 'selfDestruct', seat: 4 });
  assert.equal(t.s.sheriff, 2);
  assert.equal(t.sleep().s.round, 2);
});
test('TC09 首夜被毒、未公布的狼可以自爆，按自爆出局', () => {
  const t = new Table('classic').to('witch').do({ type: 'poison', seat: 6, target: 4 }).dawn();
  t.do({ type: 'selfDestruct', seat: 4 });
  assert.deepEqual(t.causes(4), ['selfDestruct']);
  assert.deepEqual(t.last('nightDeaths')!.seats, [4]);
});
test('TC10 第二夜被毒，继续竞选时仍可自爆', () => {
  const t = day1().signup(1, 2, 4).do({ type: 'selfDestruct', seat: 4 }).sleep();
  t.to('witch').do({ type: 'poison', seat: 6, target: 9 }).dawn().do({ type: 'selfDestruct', seat: 9 });
  assert.deepEqual(t.causes(9), ['selfDestruct']);
});
test('TC11 石像鬼、觉醒隐狼不能自爆', () => {
  new Table('gargoyle').toSpeech().rejects({ type: 'selfDestruct', seat: 12 }, 'noSkill');
  new Table('mirror').toSpeech().rejects({ type: 'selfDestruct', seat: 12 }, 'noSkill');
});
test('TC12 警长一票算 1.5 票', () => {
  const t = day1().signup(1).next().votes({ 7: [1], 8: [2] }).next();
  assert.equal(t.alive(7), false);
  assert.equal(t.alive(8), true);
});
test('TC13 已死未公布的人可以在警下投票', () => {
  const t = new Table('classic').knife(1).dawn().signup(2, 3).next().votes({ 2: [1] }).next();
  assert.equal(t.s.sheriff, 2);
});
test('TC14 已死未公布的人当选，公布时处理警徽', () => {
  const t = new Table('classic').knife(2).dawn().signup(2);
  assert.equal(t.kind, 'skills');
  t.do({ type: 'badge', seat: 2, target: 5 }).next();
  assert.equal(t.s.sheriff, 5);
});
test('MVP：获胜方得分最高的人', () => {
  const [A, B] = [1, 2];
  // 只在获胜的人里选：3 号分再高也不算
  assert.deepEqual(mvp([A, B], { [A]: 1, [B]: 5, 3: 9 }), [B]);
  // 得分优先；同分比得赞；仍相同就没有 MVP
  assert.deepEqual(mvp([A, B], { [A]: 1, [B]: 5 }, { [A]: 2 }), [B]);
  assert.deepEqual(mvp([A, B], { [A]: 5, [B]: 5 }, { [A]: 2, [B]: 1 }), [A]);
  assert.deepEqual(mvp([A, B], { [A]: 5, [B]: 5 }, { [A]: 1, [B]: 1 }), []);
});
test('TC18、25 不能给自己点赞；出局的人也能点', () => {
  assert.throws(() => addLike([], 1, 1), RuleError);
  assert.deepEqual(addLike([], 9, 1), [[9, 1]]); // 点赞不看存活状态
});
test('TC19 警长自爆，由他处理警徽', () => {
  const t = day1().signup(4).do({ type: 'selfDestruct', seat: 4 });
  t.do({ type: 'badge', seat: 4, target: 1 }).sleep();
  assert.equal(t.s.sheriff, 1);
});
test('TC20 女巫不能自救，但可以用毒', () => {
  const t = new Table('classic').knife(6).to('witch');
  assert.deepEqual(t.info(6), { knives: [6], canSave: [], poison: true });
  t.rejects({ type: 'save', seat: 6, target: 6 }, 'cannotSaveSelf').do({ type: 'poison', seat: 6, target: 4 });
});
test('TC21 同一晚只能用一瓶药', () => {
  new Table('classic').knife(5).to('witch').do({ type: 'save', seat: 6, target: 5 })
    .rejects({ type: 'poison', seat: 6, target: 4 }, 'onePotionPerNight');
});
test('TC22 空刀：女巫看到无人被杀', () => {
  const t = new Table('classic').knife(null).to('witch');
  assert.deepEqual(t.info(6)!.knives, []);
  assert.deepEqual(t.dawn().s.unannounced, []);
});
test('TC23 最后一狼刀最后一神女巫，同时被毒：狼人胜', () => {
  const t = new Table('classic', { dead: [1, 3, 11, 9, 10, 12] });
  t.knife(6).to('witch').do({ type: 'poison', seat: 6, target: 4 }).dawn();
  assert.equal(t.s.winner, 'wolf');
});
test('TC26 得刀多者被杀', () => {
  const t = new Table('classic').to('wolves');
  for (const [seat, target] of [[4, 5], [9, 5], [10, 5], [12, 8]]) t.do({ type: 'wolfVote', seat, target });
  assert.deepEqual(t.dawn().s.unannounced, [5]);
});
test('TC27 刀数相同随机', () => {
  const seen = new Set<number>();
  for (let seed = 0; seed < 40; seed++) {
    const t = new Table('classic', { seed }).to('wolves');
    for (const [seat, target] of [[4, 5], [9, 5], [10, 8], [12, 8]]) t.do({ type: 'wolfVote', seat, target });
    seen.add(t.dawn().s.unannounced[0]);
  }
  assert.deepEqual([...seen].sort(), [5, 8]);
});
test('TC28 退水者首轮不能投，再投时可以', () => {
  const t = day1().signup(1, 2, 3).do({ type: 'withdraw', seat: 3 }).next();
  t.rejects({ type: 'vote', seat: 3, target: 1 }, 'cannotVote');
  t.votes({ 1: [5], 2: [6] }).next().next().votes({ 1: [3] }).next();
  assert.equal(t.s.sheriff, 1);
});

test('E2E01 示例对局：第 5 天狼人胜', () => {
  const t = new Table('classic');
  t.knife(5).to('witch').do({ type: 'save', seat: 6, target: 5 }).to('seer').do({ type: 'check', seat: 11, target: 9 });
  assert.equal(t.last('check')!.result, 'wolf');
  t.dawn().signup(4, 10).next().votes({ 4: [1, 7], 10: [3, 8] }).next();
  t.next().votes({ 4: [1, 2, 5, 6, 7], 10: [3, 8, 9, 11] }).do({ type: 'vote', seat: 12, target: null });
  assert.equal(t.s.sheriff, 4);
  assert.deepEqual(t.last('nightDeaths')!.seats, []);
  t.do({ type: 'selfDestruct', seat: 4 }).sleep();

  t.knife(11).to('witch');
  assert.equal(t.info(6)!.knives, null); // 解药用完，看不到刀口
  t.do({ type: 'poison', seat: 6, target: 9 }).to('seer').do({ type: 'check', seat: 11, target: 7 });
  assert.equal(t.last('check')!.result, 'good');
  t.toSpeech().next().votes({ 7: [1, 2, 3, 5, 10, 12], 10: [6], 8: [7] }).next().sleep();
  assert.equal(t.alive(7), false);

  t.knife(6).toSpeech().next().votes({ 8: [10, 12], 10: [1, 2, 3, 5, 8] }).sleep();
  assert.equal(t.alive(10), false);
  t.knife(8).toSpeech().next().votes({ 2: [1, 3, 5] }).next().sleep();
  t.knife(1).toSpeech();
  assert.equal(t.alive(1), false);
  t.next().votes({ 5: [3] }).next();
  assert.equal(t.kind, 'ended');
  assert.equal(t.s.winner, 'wolf');
  assert.equal(t.s.round, 5);
});

test('夜里中毒的狼在公布死讯前自爆：死讯照样列出他，不是平安夜', () => {
  const t = new Table('classic').to('witch').do({ type: 'poison', seat: 6, target: 12 }).dawn();
  assert.equal(t.kind, 'signup');
  t.do({ type: 'selfDestruct', seat: 12 });
  assert.deepEqual([t.last('nightDeaths')!.seats, t.causes(12), t.s.players[11].out], [[12], ['selfDestruct'], true]);
  // 没有中毒的人自爆，不算昨夜出局
  const alive = new Table('classic').dawn().do({ type: 'selfDestruct', seat: 12 });
  assert.deepEqual(alive.last('nightDeaths')!.seats, []);
});

test('问不问「是否发动技能」只看板子和公开的事：没有猎人、狼王就不问，自爆不问', () => {
  const out = (board: 'dance' | 'wolfKing', seat: number) => engine.exitAsked(new Table(board).toSpeech().exile(seat).s);
  assert.deepEqual([out('dance', 5), out('wolfKing', 3), out('wolfKing', 5)], [false, true, true]);
  const boom = new Table('wolfKing').toSpeech().do({ type: 'selfDestruct', seat: 9 });
  assert.deepEqual([boom.kind, engine.exitAsked(boom.s)], ['skills', false]);
});
