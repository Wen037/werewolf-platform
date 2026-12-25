// 自定义板子用的角色：定序王子、蚀时狼妃、狼鸦之爪、炼金魔女
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nightInfo } from './api.ts';
import { Play } from './play.ts';

const v = 'villager' as const;
const check = (t: Play, n = -1) => t.s.log.filter((e) => e.type === 'check').at(n)!.result;

test('蚀时狼妃：好人对被封锁的人用的技能都落回自己身上，解药除外', () => {
  // 手册的例子：被封锁的狼自刀，又被毒、被验、被守
  const t = new Play(['witch', 'seer', 'guard', v, v, v, 'wolf', 'eclipseConsort', v, v]);
  t.to('eclipseConsort').do({ type: 'eclipse', seat: 8, target: 7 }).to('guard').do({ type: 'guard', seat: 3, target: 7 })
    .knife(7).to('witch').do({ type: 'poison', seat: 1, target: 7 }).to('seer').do({ type: 'check', seat: 2, target: 7 });
  assert.equal(check(t), 'good');
  t.day();
  assert.deepEqual([t.alive(1), t.causes(1), t.alive(7), t.causes(7)], [false, ['poison'], false, ['knife']]);
  // 真的弹回过，下一晚得知，并且没有这个技能了
  t.night(2, 'eclipseConsort');
  assert.deepEqual(nightInfo(t.s, 8), { worked: true });
  t.rejects({ type: 'eclipse', seat: 8, target: 2 }, 'alreadyDone');
});
test('蚀时狼妃：守卫被封锁又守自己，也算弹回；被封锁的守卫照样守住自己', () => {
  const t = new Play(['guard', 'seer', v, v, v, 'wolf', 'eclipseConsort', v]).to('eclipseConsort').do({ type: 'eclipse', seat: 7, target: 1 }).to('guard').do({ type: 'guard', seat: 1, target: 1 }).knife(1).day();
  assert.equal(t.alive(1), true);
  t.night(2, 'eclipseConsort').rejects({ type: 'eclipse', seat: 7, target: 2 }, 'alreadyDone');
});
test('炼金魔女圈到三只狼：狼队只能刀其中一只，都没选就随机刀一只', () => {
  const t = new Play(['alchemist', v, v, v, v, v, 'wolf', 'wolf', 'wolf', v]).to('alchemist').do({ type: 'mist', seat: 1, targets: [7, 8, 9] }).to('wolves').rejects({ type: 'wolfVote', seat: 7, target: 2 }, 'outsideMist');
  t.to('speech').next().next();
  assert.equal([7, 8, 9].filter((x) => !t.alive(x)).length, 1);
});
test('觉醒爪击：子狐迷惑到狼的那一晚也能用', () => {
  const t = new Play(['foxKit', 'seer', v, v, v, v, 'ravenClaw', 'wolf', v]).night(2, 'foxKit').do({ type: 'bewitch', seat: 1, target: 8 });
  t.to('wolves').rejects({ type: 'wolfVote', seat: 8, target: 4 }, 'sealed').to('ravenClaw').do({ type: 'ravenClaw', seat: 7, target: 4 }).day();
  assert.deepEqual([t.alive(4), t.causes(4)], [false, ['clawed']]);
});
test('蚀时狼妃：没有弹回过，技能还在；不能连续两晚封锁同一人，可以封锁自己', () => {
  const t = new Play(['seer', v, v, v, v, 'wolf', 'eclipseConsort', v]);
  t.to('eclipseConsort').do({ type: 'eclipse', seat: 7, target: 2 }).to('seer').do({ type: 'check', seat: 1, target: 3 });
  t.night(2, 'eclipseConsort').rejects({ type: 'eclipse', seat: 7, target: 2 }, 'sameTargetTwice').do({ type: 'eclipse', seat: 7, target: 7 });
  t.to('seer').do({ type: 'check', seat: 1, target: 7 });
  assert.equal(check(t), 'good');
});
test('蚀时狼妃：守卫首夜自守，次夜守被封锁者实际又守自己，第三夜不能守第二夜选的人，可以自守', () => {
  const t = new Play(['guard', v, v, v, v, 'wolf', 'eclipseConsort', v]);
  t.to('guard').do({ type: 'guard', seat: 1, target: 1 }).night(2, 'eclipseConsort').do({ type: 'eclipse', seat: 7, target: 2 });
  const third = new Play(t.s).to('guard').do({ type: 'guard', seat: 1, target: 2 }).night(3, 'guard');
  third.rejects({ type: 'guard', seat: 1, target: 2 }, 'sameTargetTwice').do({ type: 'guard', seat: 1, target: 1 });
  t.to('guard').do({ type: 'guard', seat: 1, target: 2 }).knife(1).day();
  assert.equal(t.alive(1), true);
});
test('蚀时狼妃：被封锁的人中刀又同守同救：守护弹回，不出局；他就是守卫自己，照样出局', () => {
  const roles = ['guard', 'witch', v, v, v, 'wolf', 'eclipseConsort', v] as const;
  for (const [target, lives] of [[3, true], [1, false]] as const) {
    const t = new Play([...roles]).to('eclipseConsort').do({ type: 'eclipse', seat: 7, target }).to('guard').do({ type: 'guard', seat: 1, target });
    t.knife(target).to('witch').do({ type: 'save', seat: 2, target }).day();
    assert.equal(t.alive(target), lives);
  }
});
test('蚀时狼妃和别的好人技能：摄梦、狩猎、诅咒、迷惑、送礼、查咒狐都落回自己；狼的技能照常', () => {
  const t = new Play(['dreamer', 'witcher', 'crow', 'foxKit', 'seer', 'curseFox', 'eclipseConsort', 'wolf', 'gargoyle', v, v, v]);
  t.to('dreamer').do({ type: 'dream', seat: 1, target: 10 }).night(2, 'eclipseConsort').do({ type: 'eclipse', seat: 7, target: 8 });
  const seen = new Play(t.s).to('gargoyle').do({ type: 'check', seat: 9, target: 8 });
  assert.equal(check(seen), 'wolf');
  t.to('dreamer').do({ type: 'dream', seat: 1, target: 8 }).to('crow').do({ type: 'curse', seat: 3, target: 8 })
    .to('foxKit').do({ type: 'bewitch', seat: 4, target: 8 }).knife(10).to('witcher').do({ type: 'hunt', seat: 2, target: 8 }).day();
  assert.deepEqual([1, 2, 8, 10].map((x) => t.alive(x)), [true, false, true, false]);
  t.to('exileVote').next();
  assert.deepEqual(t.seen('exileVote').at(-1)!.rows, [{ target: 3, voters: [], score: 1, extra: 1 }]);
  // 连续两晚都摄到自己就梦亡
  const fox = new Play(['seer', 'curseFox', v, v, v, 'wolf', 'eclipseConsort', v]).to('eclipseConsort').do({ type: 'eclipse', seat: 7, target: 2 });
  fox.to('seer').do({ type: 'check', seat: 1, target: 2 }).day();
  assert.equal(fox.alive(2), true);
  const gift = new Play(['merchant', v, v, v, v, 'wolf', 'eclipseConsort', v]).to('eclipseConsort').do({ type: 'eclipse', seat: 7, target: 6 });
  gift.to('merchant').do({ type: 'gift', seat: 1, target: 6, choice: 'check' }).to('lucky').do({ type: 'check', seat: 1, target: 6 });
  assert.equal(check(gift), 'good');
  assert.equal(gift.day().alive(1), true);
});
test('蚀时狼妃被恐惧：当晚不能封锁，整队也不能刀，下一晚照常', () => {
  const t = new Play(['seer', v, v, v, v, v, 'nightmare', 'eclipseConsort', v]);
  t.do({ type: 'fear', seat: 7, target: 8 }).to('eclipseConsort').rejects({ type: 'eclipse', seat: 8, target: 7 }, 'sealed');
  t.to('wolves').rejects({ type: 'wolfVote', seat: 7, target: 1 }, 'sealed').night(2, 'eclipseConsort').do({ type: 'eclipse', seat: 8, target: 7 });
});

test('狼鸦之爪：狼超过两只时不和狼队见面，狼队知道他是谁；不超过两只就入队，得到一次觉醒爪击', () => {
  const t = new Play(['witch', 'seer', v, v, v, v, 'ravenClaw', 'wolf', 'wolf', v]);
  t.to('wolves');
  assert.equal(nightInfo(t.s, 7), null);
  const info = nightInfo(t.s, 8)!;
  assert.deepEqual([info.teammates, info.raven], [[8, 9], [7]]);
  t.vote(9).night(2, 'wolves');
  assert.deepEqual(nightInfo(t.s, 7)!.teammates, [7, 8, 9]);
  t.do({ type: 'wolfVote', seat: 7, target: 3 }).to('ravenClaw').do({ type: 'ravenClaw', seat: 7, target: 4 }).day();
  assert.deepEqual([t.causes(3), t.causes(4)], [['knife'], ['clawed']]);
  t.night(3, 'ravenClaw').rejects({ type: 'ravenClaw', seat: 7, target: 5 }, 'alreadyDone');
});
test('狼鸦之爪：觉醒爪击只有觉醒守卫挡得住，也可以留到以后；他自己不能自爆', () => {
  const t = new Play(['guard', 'dreamer', 'awakenedGuard', v, v, v, 'ravenClaw', 'wolf']);
  t.day().rejects({ type: 'selfDestruct', seat: 7 }, 'noSkill').night(2, 'dreamer').do({ type: 'dream', seat: 2, target: 4 })
    .to('guard').do({ type: 'guard', seat: 1, target: 4 }).to('awakenedGuard');
  const warded = new Play(t.s).do({ type: 'guard', seat: 3, target: 4 }).to('ravenClaw').do({ type: 'ravenClaw', seat: 7, target: 4 }).day();
  assert.equal(warded.alive(4), true);
  t.to('ravenClaw').do({ type: 'ravenClaw', seat: 7, target: 4 }).day();
  assert.deepEqual([t.alive(4), t.causes(4)], [false, ['clawed']]);
});
test('狼鸦之爪：开局就只有两只狼，第一夜就入队；单独行动的狼也算数', () => {
  const two = new Play(['seer', v, v, v, v, 'ravenClaw', 'wolf', v]).to('wolves');
  assert.deepEqual(nightInfo(two.s, 6)!.teammates, [6, 7]);
  const three = new Play(['seer', v, v, v, v, 'ravenClaw', 'wolf', 'gargoyle', v, v]).to('wolves');
  assert.equal(nightInfo(three.s, 6), null);
});

test('炼金魔女的未明之雾：狼队只能在三人里刀，都没选就随机；一局一次', () => {
  const t = new Play(['alchemist', 'witch', v, v, v, v, 'wolf', 'wolf', v]);
  t.to('alchemist').do({ type: 'mist', seat: 1, targets: [3, 4, 5] }).to('wolves');
  assert.deepEqual(nightInfo(t.s, 7)!.mist, [3, 4, 5]);
  t.rejects({ type: 'wolfVote', seat: 7, target: 2 }, 'outsideMist').do({ type: 'wolfVote', seat: 7, target: null }).to('witch');
  assert.ok([3, 4, 5].includes((nightInfo(t.s, 2)!.knives as number[])[0]!));
  t.night(2, 'alchemist').rejects({ type: 'mist', seat: 1, targets: [1, 2, 9] }, 'alreadyDone');
});
test('未明之雾：不影响觉醒爪击；单独带刀的狼也只能在三人里刀，没选就随机', () => {
  const t = new Play(['alchemist', v, v, v, v, v, 'ravenClaw', 'wolf', v]);
  t.to('alchemist').do({ type: 'mist', seat: 1, targets: [3, 4, 5] }).to('ravenClaw').do({ type: 'ravenClaw', seat: 7, target: 9 }).to('speech').next().next();
  assert.equal(t.alive(9), false);
  const lone = new Play(['alchemist', v, v, v, v, v, 'gargoyle', 'wolf', v]);
  lone.vote(8).night(2, 'alchemist').do({ type: 'mist', seat: 1, targets: [3, 4, 5] }).to('wolves').rejects({ type: 'knife', seat: 7, target: 6 }, 'outsideMist').day();
  lone.next().next();
  assert.equal([3, 4, 5].filter((x) => !lone.alive(x)).length, 1);
});

test('炼金魔女的法老之蛇：先发言，再救人，再公布，再投票；用过以后天亮直接公布', () => {
  const t = new Play(['alchemist', 'hunter', v, v, v, v, 'wolf', 'wolf', v]);
  t.knife(2).day();
  assert.equal(t.seen('nightDeaths').length, 0);
  assert.equal(t.alive(2), true);
  t.next();
  assert.equal(t.step, 'rescue');
  const dead = new Play(t.s).next();
  assert.deepEqual([dead.step, dead.seen('nightDeaths').at(-1)!.seats], ['skills', [2]]);
  dead.do({ type: 'shoot', seat: 2, target: 7 }).next();
  assert.equal(dead.step, 'exileVote');
  t.rejects({ type: 'revive', seat: 1, target: 3 }, 'notKnifed').do({ type: 'revive', seat: 1, target: 2 }).next();
  assert.deepEqual([t.step, t.alive(2), t.seen('nightDeaths').at(-1)!.seats], ['exileVote', true, []]);
  t.knife(3).dawn();
  assert.deepEqual(t.seen('nightDeaths').at(-1)!.seats, [3]);
});
test('法老之蛇：只有第一天能自救；她出局以后恢复直接公布', () => {
  const t = new Play(['alchemist', v, v, v, v, v, 'wolf', 'wolf', 'seer']);
  const first = new Play(t.s).knife(1).day().next().do({ type: 'revive', seat: 1, target: 1 }).next();
  assert.equal(first.alive(1), true);
  t.night(2, 'wolves').knife(1).day().next().rejects({ type: 'revive', seat: 1, target: 1 }, 'cannotSaveSelf').next();
  assert.equal(t.alive(1), false);
  t.knife(2).dawn();
  assert.deepEqual(t.seen('nightDeaths').at(-1)!.seats, [2]);
});
test('法老之蛇：救不了觉醒爪击、毒和梦亡；能救同守同救', () => {
  const t = new Play(['alchemist', 'guard', 'witch', v, v, v, 'wolf', 'ravenClaw', v]);
  t.to('guard').do({ type: 'guard', seat: 2, target: 4 }).knife(4).to('witch').do({ type: 'save', seat: 3, target: 4 });
  const claw = new Play(t.s).to('ravenClaw').do({ type: 'ravenClaw', seat: 8, target: 4 }).day().next().do({ type: 'revive', seat: 1, target: 4 }).next();
  assert.deepEqual([claw.alive(4), claw.causes(4)], [false, ['clawed']]);
  assert.equal(new Play(t.s).day().next().next().alive(4), false);
  assert.equal(t.day().next().do({ type: 'revive', seat: 1, target: 4 }).next().alive(4), true);
  const dream = new Play(['alchemist', 'dreamer', v, v, v, v, 'wolf', 'wolf', v]).to('dreamer').do({ type: 'dream', seat: 2, target: 4 });
  dream.night(2, 'dreamer').do({ type: 'dream', seat: 2, target: 4 }).knife(2).day().next();
  // 救活摄梦人：被摄的人已经连续两晚，还是出局
  const saved = new Play(dream.s).do({ type: 'revive', seat: 1, target: 2 }).next();
  assert.deepEqual([saved.alive(2), saved.alive(4)], [true, false]);
});
test('法老之蛇：狼刀摄梦人又救活他，只梦游一晚的人不出局', () => {
  const t = new Play(['alchemist', 'dreamer', v, v, v, v, 'wolf', 'wolf', v]).to('dreamer').do({ type: 'dream', seat: 2, target: 4 }).knife(2).day().next();
  assert.deepEqual([2, 4].map((x) => new Play(t.s).next().alive(x)), [false, false]);
  t.do({ type: 'revive', seat: 1, target: 2 }).next();
  assert.deepEqual([2, 4].map((x) => t.alive(x)), [true, true]);
});
test('昨夜压着时狼自爆：先等她用蛇，再公布，直接入夜；自刀的狼不能自爆', () => {
  const t = new Play(['alchemist', v, v, v, v, v, 'wolf', 'wolf', v]).knife(2).day();
  t.do({ type: 'selfDestruct', seat: 7 });
  assert.equal(t.step, 'rescue');
  assert.equal(t.seen('nightDeaths').length, 0);
  const lost = new Play(t.s).next();
  assert.deepEqual([lost.alive(2), lost.alive(7), lost.seen('nightDeaths').length], [false, false, 1]);
  lost.next();
  assert.equal(lost.step, 'alchemist');
  t.do({ type: 'revive', seat: 1, target: 2 }).next().next();
  assert.deepEqual([t.alive(2), t.alive(7), t.s.round], [true, false, 2]);
  new Play(['alchemist', v, v, v, v, v, 'wolf', 'wolf', v]).knife(7).day().rejects({ type: 'selfDestruct', seat: 7 }, 'knifedTonight').do({ type: 'selfDestruct', seat: 8 });
});
test('昨夜压着时竞选警长照常；连续两晚被摄梦的狼自爆，吞掉梦亡', () => {
  const t = new Play(['alchemist', v, v, v, v, v, 'wolf', 'wolf', v], true).knife(2).dawn();
  t.do({ type: 'signup', seat: 7, join: true }, { type: 'signup', seat: 2, join: true }, { type: 'signup', seat: 3, join: true }).next().do({ type: 'selfDestruct', seat: 7 });
  assert.equal(t.step, 'rescue');
  t.next();
  assert.deepEqual([t.s.election.status, t.s.election.selfDestructs, t.alive(2), t.alive(7)], ['done', 1, false, false]);
  const d = new Play(['alchemist', 'dreamer', v, v, v, v, 'wolf', 'wolf', v]).to('dreamer').do({ type: 'dream', seat: 2, target: 7 }).night(2, 'dreamer').do({ type: 'dream', seat: 2, target: 7 });
  d.day().do({ type: 'selfDestruct', seat: 7 }).next();
  assert.deepEqual(d.causes(7), ['selfDestruct']);
});
test('昨夜压着时：骑士决斗先公布昨夜；白天的守护挡不住昨夜的刀；引爆失败也要公布', () => {
  const roles = ['alchemist', 'knight', 'awakenedGuard', v, v, v, 'awakenedWhiteWolfKing', 'wolf', v] as const;
  const t = new Play([...roles]).knife(4).day();
  const duel = new Play(t.s).do({ type: 'duel', seat: 2, target: 5 }).next();
  assert.deepEqual([duel.alive(2), duel.alive(4), duel.seen('nightDeaths').at(-1)!.seats], [false, false, [4]]);
  duel.next();
  assert.equal(duel.step, 'speech');
  assert.equal(duel.next().step, 'exileVote');
  t.do({ type: 'wardByDay', seat: 3, target: 4 });
  const plain = new Play(t.s).next().next();
  assert.equal(plain.alive(4), false);
  t.do({ type: 'induce', seat: 7, target: 4 }).next();
  assert.deepEqual([t.step, t.seen('induceFailed').length, t.seen('nightDeaths').length], ['speech', 1, 0]);
  t.next();
  assert.deepEqual([t.step, t.seen('nightDeaths').at(-1)!.seats], ['skills', [4]]);
});
test('昨夜压着时：狼夜里已经刀掉最后一神，白天自爆不改变胜负；救回来就继续', () => {
  const t = new Play(['alchemist', v, v, v, v, 'wolf', 'wolf']).night(1, 'wolves').knife(1).day();
  const lost = new Play(t.s).do({ type: 'selfDestruct', seat: 6 }).next();
  assert.deepEqual([lost.s.winner, lost.step], ['wolf', 'ended']);
  t.next().do({ type: 'revive', seat: 1, target: 1 }).next();
  assert.equal(t.step, 'exileVote');
});
test('炼金魔女被恐惧：当晚不能用雾，第二天不能用蛇，但照样先发言后公布', () => {
  const t = new Play(['alchemist', v, v, v, v, v, 'nightmare', 'wolf', v]).do({ type: 'fear', seat: 7, target: 1 });
  t.to('alchemist').rejects({ type: 'mist', seat: 1, targets: [2, 3, 4] }, 'sealed').knife(2).day().next().rejects({ type: 'revive', seat: 1, target: 2 }, 'sealed').next();
  assert.equal(t.alive(2), false);
});

test('定序王子：第一次投票后翻牌退回，再发言一次，然后重投；一局一次，重投后不能再退', () => {
  const t = new Play(['sequencePrince', 'seer', v, v, v, v, 'wolf', 'wolf', v]);
  t.vote(2);
  assert.equal(t.step, 'revote');
  assert.equal(t.alive(2), true);
  t.do({ type: 'rewind', seat: 1 });
  assert.equal(t.step, 'plea');
  t.rejects({ type: 'selfDestruct', seat: 7 }, 'notNow').next();
  assert.equal(t.step, 'exileVote');
  t.vote(7);
  assert.deepEqual([t.alive(2), t.alive(7)], [true, false]);
  t.night(2, 'wolves').day().vote(8).rejects({ type: 'rewind', seat: 1 }, 'alreadyDone');
});
test('定序王子：首次平票可以退回；没有发动，第二轮就不能用；被投出时也能用', () => {
  const t = new Play(['sequencePrince', 'pufferfish', v, v, v, v, 'wolf', 'wolf', v]).to('exileVote');
  for (const x of [1, 2, 3, 4]) t.do({ type: 'vote', seat: x, target: 7 });
  for (const x of [5, 6, 7, 8]) t.do({ type: 'vote', seat: x, target: 2 });
  t.do({ type: 'vote', seat: 9, target: null });
  assert.equal(t.step, 'revote');
  const second = new Play(t.s).next();
  assert.equal(second.step, 'exilePk');
  second.vote(7);
  assert.equal(second.s.phase.kind !== 'revote' && !second.alive(7), true);
  // 作废的那次投票不算数：河豚带不走
  t.do({ type: 'rewind', seat: 1 }).next().vote(7).to('dusk').rejects({ type: 'sting', seat: 2 }, 'nobodyVoted');
  const self = new Play(['sequencePrince', 'seer', v, v, v, v, 'wolf', 'wolf', v]).vote(1).do({ type: 'rewind', seat: 1 }).next().vote(8);
  assert.equal(self.alive(1), true);
});
