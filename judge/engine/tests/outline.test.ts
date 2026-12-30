// 《狼人杀结算机制大纲 v0.3》
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engine } from './api.ts';
import { Table } from './helpers.ts';

const WOLVES = [9, 10, 11];

test('放逐平票：平票的人不能投；再平无人出局', () => {
  const t = new Table('classic').toSpeech().next().votes({ 7: [1], 8: [2] }).next();
  assert.equal(t.kind, 'exilePk');
  t.next().rejects({ type: 'vote', seat: 7, target: 8 }, 'cannotVote');
  t.votes({ 7: [1], 8: [2] }).next();
  assert.equal(t.last('noExile')!.day, 1);
  assert.equal(t.s.round, 2);
});
test('白痴翻牌免死，之后不能投票', () => {
  const t = new Table('classic').toSpeech().exile(1);
  assert.equal(t.alive(1), true);
  t.toSpeech().next().rejects({ type: 'vote', seat: 1, target: 2 }, 'cannotVote');
});
test('猎人：被刀能开枪，被毒不能，又刀又毒也不能', () => {
  const run = (knife: number | null, poison: boolean) => {
    const t = new Table('classic').knife(knife).to('witch');
    if (poison) t.do({ type: 'poison', seat: 6, target: 3 });
    return t.dawn().next();
  };
  const t = run(3, false).do({ type: 'shoot', seat: 3, target: 4 });
  assert.deepEqual(t.causes(4), ['shot']);
  run(null, true).rejects({ type: 'shoot', seat: 3, target: 4 }, 'noSkill');
  run(3, true).rejects({ type: 'shoot', seat: 3, target: 4 }, 'noSkill');
});
test('猎人是最后一神：出局即结束，不能开枪', () => {
  const t = new Table('classic', { dead: [1, 6, 11] }).toSpeech().exile(3);
  assert.equal(t.kind, 'ended');
  assert.equal(t.s.winner, 'wolf');
});
test('审核第 9 条：夜里分出胜负，仍竞选，公布死讯时宣布', () => {
  const t = new Table('classic', { dead: [2, 5, 7] }).knife(8).dawn();
  assert.equal(t.s.winner, 'wolf');
  assert.equal(t.kind, 'signup');
  assert.equal(t.last('gameOver'), undefined);
  t.signup(1, 3).next().votes({ 1: [6] }).next();
  assert.equal(t.s.sheriff, 1);
  assert.equal(t.kind, 'ended');
});
test('守护或解药各自能救，同守同救是奶死；守卫不挡毒', () => {
  const run = (guard: boolean, save: boolean) => {
    const t = new Table('beauty');
    if (guard) t.do({ type: 'guard', seat: 3, target: 5 });
    t.knife(5).to('witch');
    if (save) t.do({ type: 'save', seat: 2, target: 5 });
    return t.dawn().alive(5);
  };
  assert.deepEqual([run(false, false), run(true, false), run(false, true), run(true, true)], [false, true, true, false]);
  const t = new Table('beauty').do({ type: 'guard', seat: 3, target: 5 }).to('witch').do({ type: 'poison', seat: 2, target: 5 }).dawn();
  assert.equal(t.alive(5), false);
});
test('守卫不能连续两晚守同一人', () => {
  const t = new Table('beauty').do({ type: 'guard', seat: 3, target: 5 }).toSpeech().next().next();
  t.rejects({ type: 'guard', seat: 3, target: 5 }, 'sameTargetTwice');
});

// ── 警长 ──
test('警长平票再投：落选没退水的人能投，平票的人不能投', () => {
  const t = new Table('classic').dawn().signup(1, 2, 3).next();
  t.rejects({ type: 'vote', seat: 3, target: 1 }, 'cannotVote').votes({ 1: [5], 2: [6] }).next().next();
  t.rejects({ type: 'vote', seat: 1, target: 2 }, 'cannotVote').votes({ 1: [3] }).next();
  assert.equal(t.s.sheriff, 1);
});
test('上警报名时自爆：第二天不重新报名，直接退水和投票', () => {
  const t = new Table('classic').dawn();
  for (const seat of [1, 2, 4]) t.do({ type: 'signup', seat, join: true });
  t.do({ type: 'selfDestruct', seat: 4 }).sleep().dawn();
  assert.equal(t.kind, 'campaign');
  assert.deepEqual(t.s.election.candidates, [1, 2]);
  const voting = new Table('classic');
  voting.s = structuredClone(t.s);
  voting.next().rejects({ type: 'vote', seat: 2, target: 1 }, 'cannotVote').votes({ 1: [3] }).next();
  assert.equal(voting.s.sheriff, 1);
  assert.equal(t.do({ type: 'withdraw', seat: 1 }).s.sheriff, 2);
});
test('上警报名时自爆，已报名的只有一人：第二天当选；没有人：第二天警徽流失', () => {
  const one = new Table('classic').dawn().do({ type: 'signup', seat: 1, join: true }).do({ type: 'selfDestruct', seat: 4 }).sleep();
  assert.equal(one.s.sheriff, null);
  assert.equal(one.dawn().s.sheriff, 1);
  const none = new Table('classic').dawn().do({ type: 'selfDestruct', seat: 4 }).sleep();
  assert.equal(none.s.badgeLost, false);
  assert.equal(none.dawn().s.badgeLost, true);
});
test('白痴警长翻牌：移交警徽后入夜；不处理算撕掉；警徽不能交给翻牌的白痴', () => {
  const flip = () => new Table('classic').dawn().signup(1).exile(1);
  const t = flip();
  assert.equal(t.kind, 'skills');
  t.rejects({ type: 'badge', seat: 1, target: 1 }, 'badTarget').do({ type: 'badge', seat: 1, target: 5 }).sleep();
  assert.equal(t.s.sheriff, 5);
  assert.equal(t.alive(1), true);
  t.toSpeech().exile(5).rejects({ type: 'badge', seat: 5, target: 1 }, 'badTarget');
  const torn = flip().sleep();
  assert.equal(torn.s.sheriff, null);
  assert.equal(torn.s.badgeLost, true);
});

// ── 狼美人骑士 ──
const charm = (target: number, dead: number[] = []) =>
  new Table('beauty', { dead }).to('wolfBeauty').do({ type: 'charm', seat: 12, target });

test('狼美人被放逐或被毒：殉情', () => {
  const t = charm(5).toSpeech().exile(12);
  assert.deepEqual(t.causes(5), ['lovesick']);
  const p = charm(5).to('witch').do({ type: 'poison', seat: 2, target: 12 }).dawn();
  assert.deepEqual(p.s.unannounced, [5, 12]);
});
test('被魅惑的猎人又刀又殉情：只出局一次，不能开枪；狼美人没死就能开枪', () => {
  const knifed = () => new Table('beauty').assign(4, 'hunter').knife(4).to('wolfBeauty').do({ type: 'charm', seat: 12, target: 4 });
  const t = knifed().to('witch').do({ type: 'poison', seat: 2, target: 12 }).dawn().next();
  assert.deepEqual(t.last('nightSettled')!.dead, [{ seat: 4, causes: ['knife', 'lovesick'] }, { seat: 12, causes: ['poison'] }]);
  assert.deepEqual(engine.exitStatus(t.s, 4), { skills: [], blocked: ['lovesick'] });
  assert.equal(t.s.deeds.filter((d) => d.kind === 'out' && d.target === 4 && d.cause === 'lovesick').length, 0);
  assert.deepEqual(engine.exitStatus(knifed().dawn().next().s, 4), { skills: ['shoot'], blocked: [] });
});
test('狼美人被决斗：不带人，立即入夜', () => {
  const t = charm(5).toSpeech().do({ type: 'duel', seat: 4, target: 12 }).sleep();
  assert.equal(t.alive(5), true);
  assert.equal(t.s.round, 2);
});
test('狼美人不能连续魅惑同一人；当晚不选就是空连，不带人；不能被刀、不能自爆', () => {
  const t = charm(5).toSpeech().rejects({ type: 'selfDestruct', seat: 12 }, 'noSkill').next().next();
  t.to('wolves').rejects({ type: 'wolfVote', seat: 9, target: 12 }, 'cannotKnifeBeauty');
  t.to('wolfBeauty').rejects({ type: 'charm', seat: 12, target: 5 }, 'sameTargetTwice');
  assert.equal(t.toSpeech().exile(12).alive(5), true);
});
test('狼美人连 5、空连、再连 5 可以；空连那晚被毒也不带人', () => {
  const skip = () => charm(5).toSpeech().next().next();
  const again = skip().toSpeech().next().next().to('wolfBeauty').do({ type: 'charm', seat: 12, target: 5 });
  assert.equal(again.toSpeech().exile(12).alive(5), false);
  const poisoned = skip().to('witch').do({ type: 'poison', seat: 2, target: 12 }).dawn();
  assert.deepEqual([poisoned.alive(12), poisoned.alive(5)], [false, true]);
});
test('最后一狼狼美人带走最后一神：狼人胜（放逐、被毒）', () => {
  const t = charm(1, [...WOLVES, 2, 3, 4]).toSpeech().exile(12);
  assert.equal(t.s.winner, 'wolf');
  const p = charm(2, [...WOLVES, 1, 3, 4]).to('witch').do({ type: 'poison', seat: 2, target: 12 }).dawn();
  assert.equal(p.s.winner, 'wolf');
});
test('骑士决斗好人：骑士出局，发言继续；一局一次', () => {
  const t = new Table('beauty').toSpeech().do({ type: 'duel', seat: 4, target: 5 }).next();
  assert.equal(t.kind, 'speech');
  assert.equal(t.alive(4), false);
  assert.equal(t.alive(5), true);
  t.rejects({ type: 'duel', seat: 4, target: 9 }, 'noSkill');
});

// ── 镜隐迷踪 ──
const mimic = (target: number, dead: number[] = []) =>
  new Table('mirror', { dead }).to('hiddenWolf').do({ type: 'mimic', seat: 12, target });
/** 模仿后到第二夜，轮到觉醒隐狼 */
const night2 = (target: number, dead: number[] = []) => mimic(target, dead).toSpeech().next().next().to('hiddenWolf');

test('觉醒隐狼：模仿后当晚就显示新身份，技能次夜才能用', () => {
  const seen = (t: Table) => t.to('mirror').do({ type: 'check', seat: 1, target: 12 }).last('check')!.result;
  assert.equal(seen(new Table('mirror')), 'hiddenWolf');
  assert.equal(seen(mimic(5)), 'villager');
  assert.equal(seen(mimic(1)), 'mirror');
  mimic(2).rejects({ type: 'poison', seat: 12, target: 5 }, 'noSkill');
  night2(2).rejects({ type: 'mimic', seat: 12, target: 3 }, 'mimicUsed');
  assert.deepEqual(night2(2).do({ type: 'poison', seat: 12, target: 5 }).dawn().last('nightDeaths')!.seats, [5]);
});
test('觉醒隐狼模仿守卫：刀毒都挡，又被救是奶死', () => {
  const t = night2(4).do({ type: 'guard', seat: 12, target: 5 }).knife(5).to('witch');
  const poisoned = structuredClone(t.s);
  assert.equal(t.do({ type: 'save', seat: 2, target: 5 }).dawn().alive(5), false);
  t.s = poisoned;
  assert.equal(t.do({ type: 'poison', seat: 2, target: 5 }).dawn().alive(5), true);
});
test('觉醒隐狼模仿猎人：天亮生效，被放逐可开枪；猎人被枪杀还能再开枪', () => {
  const t = mimic(3).toSpeech().exile(12).do({ type: 'shoot', seat: 12, target: 3 }).do({ type: 'shoot', seat: 3, target: 9 });
  assert.equal(t.alive(9), false);
});
test('觉醒隐狼模仿魔镜少女：可查具体身份，不能重复查', () => {
  const t = night2(1).do({ type: 'check', seat: 12, target: 2 });
  assert.equal(t.last('check')!.result, 'witch');
  t.toSpeech().next().next().to('hiddenWolf').rejects({ type: 'check', seat: 12, target: 2 }, 'alreadyChecked');
});
test('觉醒隐狼带刀：狼队在时不能刀；全灭后能刀，同晚还能用技能', () => {
  night2(2).to('wolves').rejects({ type: 'knife', seat: 12, target: 5 }, 'noKnife');
  const t = night2(2, WOLVES).do({ type: 'poison', seat: 12, target: 6 }).to('wolves').do({ type: 'knife', seat: 12, target: 5 });
  assert.deepEqual(t.dawn().last('nightDeaths')!.seats, [5, 6]);
});
test('额外狼刀：在自己那一步用，带刀当晚可用，也可以留到以后；一局一次', () => {
  // 第 1 夜模仿狼人，第 1 天起逐个放逐狼人，之后带刀
  const t = mimic(9).toSpeech().exile(9).sleep().toSpeech().exile(10).sleep().to('hiddenWolf');
  t.rejects({ type: 'extraKnife', seat: 12, target: 5 }, 'noKnife').toSpeech().exile(11).sleep().to('hiddenWolf');
  const saved = structuredClone(t.s);
  t.do({ type: 'extraKnife', seat: 12, target: 6 }).to('wolves').rejects({ type: 'knife', seat: 12, target: 6 }, 'sameTargetTwice').do({ type: 'knife', seat: 12, target: 5 }).to('witch');
  assert.deepEqual(t.info(2)!.knives, [5, 6]);
  assert.equal(t.do({ type: 'save', seat: 2, target: 6 }).dawn().alive(6), true);
  t.toSpeech().next().next().to('hiddenWolf').rejects({ type: 'extraKnife', seat: 12, target: 7 }, 'noKnife');
  // 带刀当晚不用，下一晚用
  t.s = saved;
  t.to('wolves').do({ type: 'knife', seat: 12, target: 5 }).toSpeech().next().next().to('hiddenWolf');
  t.do({ type: 'extraKnife', seat: 12, target: 7 }).to('wolves').do({ type: 'knife', seat: 12, target: 6 });
  assert.deepEqual(t.dawn().last('nightDeaths')!.seats, [6, 7]);
});
test('额外狼刀只限模仿普通狼人；模仿其他身份，带刀后也没有', () => {
  for (const target of [1, 2, 3, 4, 5]) night2(target, WOLVES).rejects({ type: 'extraKnife', seat: 12, target: 6 }, 'noSkill');
});

// ── 石像鬼守墓人 ──
test('石像鬼：查具体身份；狼队全灭后同晚可查可刀；预言家查为狼', () => {
  const t = new Table('gargoyle', { dead: WOLVES }).to('gargoyle');
  t.do({ type: 'check', seat: 12, target: 2 });
  assert.equal(t.last('check')!.result, 'witch');
  t.to('wolves').do({ type: 'knife', seat: 12, target: 5 }).to('seer').do({ type: 'check', seat: 1, target: 12 });
  assert.equal(t.last('check')!.result, 'wolf');
  assert.deepEqual(t.dawn().s.unannounced, [5]);
  new Table('gargoyle').to('wolves').rejects({ type: 'knife', seat: 12, target: 5 }, 'noKnife');
});
test('最后一名普通狼夜里出局：石像鬼从下一晚起带刀', () => {
  const t = new Table('gargoyle', { dead: [9, 10] });
  t.to('wolves').rejects({ type: 'knife', seat: 12, target: 5 }, 'noKnife');
  t.to('witch').do({ type: 'poison', seat: 2, target: 11 }).toSpeech().next().next();
  t.to('wolves').do({ type: 'knife', seat: 12, target: 5 });
});
test('守墓人只看到好人或狼人；没人被放逐则无结果', () => {
  const t = new Table('gargoyle').toSpeech().exile(12).sleep().to('gravekeeper');
  assert.deepEqual(t.info(4), { exiled: 12, side: 'wolf' });
  t.toSpeech().next().next().to('gravekeeper');
  assert.deepEqual(t.info(4), { exiled: null, side: null });
});
