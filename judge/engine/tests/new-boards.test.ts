// 侦探怪盗、舞者假面，按 12 月 22 日的答复
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Table } from './helpers.ts';

const WOLVES = [9, 10, 11];

// ── 侦探怪盗：1 侦探 2 警犬 3 女巫 4 守卫 5–8 民 9–11 狼 12 怪盗狼王 ──
const flip = (t: Table) => t.toSpeech().do({ type: 'investigate', seat: 1 });
/** 侦探翻牌、发言结束，指定一人 */
const accuse = (target: number, t = new Table('detective')) => flip(t).next().do({ type: 'accuse', seat: 1, target });
const cloaked = (dead: number[] = []) => new Table('detective', { dead }).to('phantomKing').do({ type: 'cloak', seat: 12 });

test('侦探翻牌：拿到警徽，已流失也能拿；当天狼人不能自爆；一局一次', () => {
  const t = flip(new Table('detective'));
  assert.equal(t.s.sheriff, 1);
  assert.equal(t.s.badgeLost, false);
  assert.equal(t.kind, 'speech');
  assert.equal(t.last('revealed')!.role, 'detective');
  t.rejects({ type: 'selfDestruct', seat: 9 }, 'noInterruptToday').rejects({ type: 'investigate', seat: 1 }, 'alreadyDone');
  // 原警长选完发言顺序才能翻；警徽转给侦探，发言顺序不变
  const taken = new Table('detective').dawn().signup(5);
  while (taken.kind !== 'speech') taken.next();
  taken.rejects({ type: 'investigate', seat: 1 }, 'directionFirst').do({ type: 'direction', seat: 5, clockwise: false });
  const { order } = taken.s.speaking!;
  taken.do({ type: 'investigate', seat: 1 });
  assert.equal(taken.s.sheriff, 1);
  assert.deepEqual([taken.s.speaking!.order, taken.s.speaking!.chosenBy], [order, null]);
});
test('侦探指定一人：翻牌亮身份并出局，代替放逐投票，然后入夜', () => {
  const t = flip(new Table('detective')).next();
  assert.equal(t.kind, 'verdict');
  t.rejects({ type: 'accuse', seat: 2, target: 9 }, 'noSkill').rejects({ type: 'accuse', seat: 1, target: 1 }, 'badTarget');
  t.do({ type: 'accuse', seat: 1, target: 9 });
  assert.deepEqual([t.last('revealed')!.seat, t.last('revealed')!.role, t.alive(9)], [9, 'wolf', false]);
  assert.equal(t.sleep().s.round, 2);
  assert.equal(t.last('exileVote'), undefined);
  // 下一个白天恢复正常放逐，狼人也能自爆
  t.toSpeech().do({ type: 'selfDestruct', seat: 10 });
});
test('警犬：指定的是好人就能咬人，是狼人就能查好坏，只有当晚能用', () => {
  const good = accuse(5).sleep().to('dog');
  good.rejects({ type: 'check', seat: 2, target: 9 }, 'noSkill');
  const wolf = accuse(9).sleep().to('dog');
  wolf.rejects({ type: 'bite', seat: 2, target: 6 }, 'noSkill').do({ type: 'check', seat: 2, target: 12 });
  assert.equal(wolf.last('check')!.result, 'wolf');
  // 当晚不用就没了
  good.toSpeech().next().next().to('dog').rejects({ type: 'bite', seat: 2, target: 6 }, 'notYourTurn');
});
test('警犬咬人：守卫挡不住，女巫看不到', () => {
  const t = accuse(5).sleep().to('guard').do({ type: 'guard', seat: 4, target: 6 }).to('witch');
  assert.deepEqual(t.info(3)!.knives, []);
  t.to('dog').do({ type: 'bite', seat: 2, target: 6 }).dawn();
  assert.deepEqual(t.causes(6), ['bitten']);
});
test('侦探没翻牌就死了：警犬没有技能', () => {
  const t = new Table('detective').knife(1).toSpeech().next().next().to('dog');
  assert.equal(t.alive(1), false);
  t.rejects({ type: 'bite', seat: 2, target: 6 }, 'notYourTurn').rejects({ type: 'check', seat: 2, target: 6 }, 'notYourTurn');
});
test('怪盗顶盾：免疫毒；被放逐时翻牌但不出局，当天平安日', () => {
  const t = cloaked().to('witch').do({ type: 'poison', seat: 3, target: 12 }).toSpeech().exile(12);
  assert.deepEqual([t.alive(12), t.kind, t.s.round], [true, 'night', 2]);
  assert.deepEqual([t.last('revealed')!.role, t.last('noExile')!.day], ['phantomKing', 1]);
  // 盾只管一个昼夜
  assert.equal(t.toSpeech().exile(12).alive(12), false);
});
test('侦探指定顶盾的怪盗：翻牌、不出局、入夜，警犬不激活', () => {
  const t = accuse(12, cloaked());
  assert.deepEqual([t.alive(12), t.kind, t.s.round, t.last('revealed')!.role], [true, 'night', 2, 'phantomKing']);
  t.to('dog').rejects({ type: 'check', seat: 2, target: 6 }, 'notYourTurn');
});
test('怪盗：没顶盾和顶盾当天不能自爆，之后可以；只剩他一只狼也能顶盾；一局一次', () => {
  new Table('detective').toSpeech().rejects({ type: 'selfDestruct', seat: 12 }, 'cloakFirst');
  const t = cloaked().toSpeech().rejects({ type: 'selfDestruct', seat: 12 }, 'cloakFirst').next().next();
  t.to('phantomKing').rejects({ type: 'cloak', seat: 12 }, 'alreadyDone').toSpeech().do({ type: 'selfDestruct', seat: 12 });
  assert.equal(t.alive(12), false);
  const last = cloaked(WOLVES).toSpeech().exile(12);
  assert.deepEqual([last.alive(12), last.s.winner], [true, null]);
  // 前几晚没用，以后哪一晚都能用
  const later = new Table('detective').toSpeech().next().next().to('phantomKing').do({ type: 'cloak', seat: 12 });
  assert.equal(later.toSpeech().exile(12).alive(12), true);
});
test('侦探超时不指定：判违规离场，角色还活着、警徽留着，要被刀或被放逐才出局', () => {
  const dq = () => flip(new Table('detective')).next().next();
  const t = dq();
  assert.deepEqual([t.kind, t.s.round, t.alive(1), t.s.players[0].absent, t.last('disqualified')!.seat, t.s.sheriff], ['night', 2, true, true, 1, 1]);
  t.to('dog').rejects({ type: 'bite', seat: 2, target: 9 }, 'notYourTurn');
  t.toSpeech();
  assert.ok(!t.s.speaking!.order.includes(1));
  // 随机警左或警右，从警长旁边那位开始
  assert.equal(t.s.speaking!.chosenBy, null);
  for (const clockwise of [true, false]) {
    const side = dq();
    while (side.kind !== 'speech') side.do({ type: 'next', speaking: { first: 7, clockwise } });
    assert.equal(side.s.speaking!.order[0], clockwise ? 2 : 12);
  }
  t.rejects({ type: 'direction', seat: 1, clockwise: true }, 'absent').next();
  assert.ok(t.s.phase.kind === 'exileVote' && !t.s.phase.voters.includes(1) && t.s.phase.candidates.includes(1));
  const out = dq().toSpeech().exile(1);
  // 出局时不等移交，警徽直接算撕掉
  assert.deepEqual([out.alive(1), out.s.sheriff, out.s.badgeLost], [false, null, true]);
  out.rejects({ type: 'badge', seat: 1, target: 2 }, 'absent').sleep();
  assert.equal(dq().knife(1).dawn().alive(1), false);
  const off = flip(new Table('detective', { rules: { verdictTimeout: 'noExile' } })).next().next();
  assert.deepEqual([off.s.players[0].absent, off.kind, off.s.round, off.last('noExile')!.day], [false, 'night', 2, 1]);
});

test('违规离场的人：可选的技能不发动，必须用的由系统随机', () => {
  const t = new Table('dance').toSpeech();
  for (const x of [3, 4]) t.s.players[x - 1].absent = true;
  t.next().next().to('dancer').rejects({ type: 'dance', seat: 4, targets: [1, 2, 3] }, 'absent');
  assert.deepEqual(t.s.night.shields, []);
  t.next();
  assert.equal(t.s.players[3].usage.dance.last.length, 3);
  // 离场的猎人死了也不开枪
  const h = new Table('classic').toSpeech();
  h.s.players[2].absent = true;
  h.exile(3).rejects({ type: 'shoot', seat: 3, target: 4 }, 'absent');
});

// ── 舞者假面：1 预 2 女 3 守 4 舞者 5–8 民 9–11 狼 12 假面 ──
/** 第二晚，轮到舞者 */
const night2 = (dead: number[] = []) => new Table('dance', { dead }).toSpeech().next().next().to('dancer');
const dance = (t: Table, ...targets: number[]) => t.do({ type: 'dance', seat: 4, targets });

test('舞池：同阵营没事；不同阵营，人少的一方出局', () => {
  const run = (...pool: number[]) => dance(night2(), ...pool).dawn().s.unannounced.concat([]);
  const died = (...pool: number[]) => dance(night2(), ...pool).dawn().last('nightDeaths')!.seats;
  assert.deepEqual(run(5, 6, 7), []);
  assert.deepEqual(died(5, 6, 9), [9]);
  assert.deepEqual(died(5, 9, 10), [5]);
});
test('舞者：第二晚起，必须选三个不同的人，每人一局一次，不选则随机', () => {
  new Table('dance').to('dancer').rejects({ type: 'dance', seat: 4, targets: [5, 6, 7] }, 'notThisNight');
  const t = night2().rejects({ type: 'dance', seat: 4, targets: [5, 5, 6] }, 'badTarget').rejects({ type: 'dance', seat: 4, targets: [5, 6] }, 'badTarget');
  dance(t, 4, 5, 6).toSpeech().next().next().to('dancer');
  t.rejects({ type: 'dance', seat: 4, targets: [4, 7, 8] }, 'alreadyDanced').next();
  const picked = t.s.players[3].usage.dance.last;
  assert.equal(new Set(picked).size, 3);
  assert.ok(picked.every((x) => ![4, 5, 6].includes(x)));
});
test('可选的人不够三个：不能起舞', () => {
  // 第二晚选 4、5、6，剩下没跳过的只有 9、12，不够三个
  const t = dance(night2([1, 2, 3, 7, 8, 10, 11]), 4, 5, 6).toSpeech().next().next().to('dancer').next();
  assert.equal(t.s.players[3].usage.dance.times, 1);
});
test('舞者自己在舞池：三人不怕狼刀；不在时照样会死', () => {
  assert.equal(dance(night2(), 4, 5, 6).knife(5).dawn().alive(5), true);
  assert.equal(dance(night2(), 5, 6, 7).knife(5).dawn().alive(5), false);
  // 不算守护，女巫同时用解药也不会奶死
  assert.equal(dance(night2(), 4, 5, 6).knife(5).to('witch').do({ type: 'save', seat: 2, target: 5 }).dawn().alive(5), true);
});
test('舞池出局，守卫救不了；舞者和假面不怕毒', () => {
  assert.equal(dance(new Table('dance').toSpeech().next().next().to('guard').do({ type: 'guard', seat: 3, target: 5 }).to('dancer'), 5, 9, 10).dawn().alive(5), false);
  for (const target of [4, 12]) assert.equal(new Table('dance').to('witch').do({ type: 'poison', seat: 2, target }).dawn().alive(target), true);
});
test('假面：查人在不在舞池；面具让阵营相反，可以给自己；不能连续两晚给同一人', () => {
  const t = dance(night2(), 5, 6, 9).to('masker').do({ type: 'peek', seat: 12, target: 9 });
  assert.equal(t.last('peek')!.result, true);
  // 6 号戴面具算狼：好人 5，狼 6、9，出局的是 5
  t.do({ type: 'mask', seat: 12, target: 6 }).dawn();
  assert.deepEqual(t.last('nightDeaths')!.seats, [5]);
  t.toSpeech().next().next().to('masker').rejects({ type: 'mask', seat: 12, target: 6 }, 'sameTargetTwice');
  const self = dance(night2(), 5, 6, 12).to('masker').do({ type: 'mask', seat: 12, target: 12 }).dawn();
  assert.deepEqual(self.last('nightDeaths')!.seats, []);
});
test('假面：不能自爆；其他狼都出局后带刀；预言家查为狼人', () => {
  const t = new Table('dance').to('wolves').rejects({ type: 'knife', seat: 12, target: 5 }, 'noKnife');
  t.to('seer').do({ type: 'check', seat: 1, target: 12 });
  assert.equal(t.last('check')!.result, 'wolf');
  t.toSpeech().rejects({ type: 'selfDestruct', seat: 12 }, 'noSkill');
  assert.equal(new Table('dance', { dead: WOLVES }).to('wolves').do({ type: 'knife', seat: 12, target: 5 }).dawn().alive(5), false);
});
test('狼刀先于舞池：狼刀最后一民的同时，最后一狼死在舞池，狼胜', () => {
  const t = dance(night2([6, 7, 8, 10, 11, 12]), 1, 2, 9).knife(5).dawn();
  assert.equal(t.s.winner, 'wolf');
});
