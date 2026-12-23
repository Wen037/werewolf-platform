// 双身份（金宝宝）：9 人，每人两张牌、两条命
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardProblems, BOARDS, engine, newGame, score } from './api.ts';
import { Table } from './helpers.ts';

/** 1 预+民 2 女+民 3 猎+守 4 白痴+替罪羊 5、6 金宝宝 7 金刚狼 8 民+狼 9 民+隐狼 */
const start = () => new Table('dualIdentity').next();
const left = (t: Table, seat: number) => (t.alive(seat) ? t.s.players[seat - 1].cards.length : 0);
const roles = (t: Table, seat: number) => t.s.players[seat - 1].cards.map((c) => c.role);
/** 两轮都平票：a、b 各得一票 */
const tie = (t: Table, a: number, b: number) => {
  t.next().votes({ [a]: [b], [b]: [a] }).next();
  assert.equal(t.kind, 'exilePk');
  return t.next().votes({ [a]: [6], [b]: [7] }).next();
};

test('发牌：9 人各两张，没有金宝宝就重发；复刻牌变成另一张牌', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const s = newGame({ board: 'dualIdentity', seed });
    assert.equal(s.players.length, 9);
    assert.ok(s.players.every((p) => p.cards.length === 2 && p.role === p.cards[0].role));
    assert.ok(s.players.some((p) => p.combos.includes('goldenBaby')));
    const copy = s.players.find((p) => p.cards.some((c) => c.copied))!;
    assert.equal(copy.cards[0].role, copy.cards[1].role);
    assert.ok(s.players.every((p) => p.cards.findIndex((c) => c.role === 'lurkingWolf') !== 0 || p.cards[1].role === 'lurkingWolf'), '隐狼放最后');
  }
  const t = new Table('dualIdentity');
  assert.deepEqual([5, 6, 7].map((x) => t.s.players[x - 1].combos), [['goldenBaby'], ['goldenBaby'], ['steelWolf']]);
});
test('首夜之前各自排顺序；隐狼固定第二张', () => {
  const t = new Table('dualIdentity');
  assert.equal(t.kind, 'arrange');
  t.do({ type: 'arrange', seat: 3, order: [1, 0] }).do({ type: 'arrange', seat: 8, order: [1, 0] }).do({ type: 'arrange', seat: 9, order: [1, 0] });
  assert.deepEqual([roles(t, 3), roles(t, 8), roles(t, 9)], [['guard', 'hunter'], ['wolf', 'villager'], ['villager', 'lurkingWolf']]);
  t.rejects({ type: 'arrange', seat: 3, order: [0, 0] }, 'badOrder').rejects({ type: 'vote', seat: 3, target: 1 }, 'notNow');
  t.next().rejects({ type: 'arrange', seat: 3, order: [1, 0] }, 'notNow');
  assert.deepEqual(engine.hand(t.s, 3), { cards: [{ role: 'guard', copied: false }, { role: 'hunter', copied: false }], lost: [], combos: [] });
});
test('夜里：金宝宝先互认；第二张是隐狼的人一起刀，第二张是普通狼人的还不睁眼', () => {
  const t = start();
  assert.deepEqual([t.step, t.info(5), t.info(1)], ['goldenBaby', { babies: [5, 6] }, null]);
  t.to('wolves');
  assert.deepEqual([t.info(7)!.teammates, t.info(9)!.teammates, t.info(8)], [[7, 9], [7, 9], null]);
  t.rejects({ type: 'wolfVote', seat: 8, target: 1 }, 'notYourTurn');
  assert.equal(t.info(3), null, '第二张的守卫还不能用');
});
test('查验：有一张狼就是狼人；第二张是隐狼的，显示第一张', () => {
  const see = (target: number) => start().to('seer').do({ type: 'check', seat: 1, target }).last('check')!.result;
  assert.deepEqual([7, 8, 9, 5].map(see), ['wolf', 'wolf', 'good', 'good']);
  const t = start().knife(9).toSpeech().next().next().to('seer').do({ type: 'check', seat: 1, target: 9 });
  assert.equal(t.last('check')!.result, 'wolf', '第一张掉了，隐狼就查得出来');
});
test('夜里掉第一张牌：只公布掉了一张，当天不能发言和投票，第二天恢复；第二张牌接着用', () => {
  const t = start().knife(1).toSpeech();
  assert.deepEqual([left(t, 1), t.last('nightDeaths')!.seats, t.last('cardLost')], [1, [1], { day: 1, public: true, type: 'cardLost', seat: 1, left: 1 }]);
  assert.ok(!t.s.speaking!.order.includes(1));
  t.next();
  assert.ok(t.s.phase.kind === 'exileVote' && !t.s.phase.voters.includes(1) && t.s.phase.candidates.includes(1));
  t.next().toSpeech();
  assert.ok(t.s.speaking!.order.includes(1));
  t.next().rejects({ type: 'vote', seat: 1, target: 99 }, 'badTarget');
  const again = start().knife(1).toSpeech().next().next().to('seer');
  assert.equal(again.info(1), null, '预言家那张已经掉了');
  assert.equal(again.dawn().alive(1), true);
});
test('第一张是猎人：掉牌时开枪，自己还在场；之后用守卫', () => {
  const t = start().knife(3).dawn().next();
  t.rejects({ type: 'shoot', seat: 3, target: 3 }, 'badTarget').do({ type: 'shoot', seat: 3, target: 7 });
  assert.deepEqual([left(t, 3), left(t, 7)], [1, 1]);
  assert.ok(t.rejects({ type: 'shoot', seat: 3, target: 7 }, 'noSkill').toSpeech().s.speaking!.order.includes(7), '白天掉牌不影响当天发言');
  t.next().next().to('guard').do({ type: 'guard', seat: 3, target: 5 });
  const poisoned = start().to('witch').do({ type: 'poison', seat: 2, target: 3 }).dawn().next();
  poisoned.rejects({ type: 'shoot', seat: 3, target: 7 }, 'noSkill');
  assert.deepEqual([engine.exitStatus(poisoned.s, 3), engine.exitStatus(poisoned.next().s, 3)], [{ skills: [], blocked: ['poison'] }, null]);
});
test('同一晚中刀又中毒：掉两张，彻底出局', () => {
  const t = start().knife(1).to('witch').do({ type: 'poison', seat: 2, target: 1 }).dawn();
  assert.deepEqual([t.alive(1), t.s.unannounced, t.last('nightSettled')!.dead], [false, [1], [{ seat: 1, causes: ['knife', 'poison'] }]]);
});
test('警长掉第一张牌：移交警徽，可以给自己；超时算撕掉', () => {
  const lost = () => start().dawn().signup(1).toSpeech().exile(1);
  const t = lost();
  assert.deepEqual([t.kind, left(t, 1)], ['skills', 1]);
  assert.equal(lost().do({ type: 'badge', seat: 1, target: 1 }).rejects({ type: 'badge', seat: 1, target: 2 }, 'noBadge').s.sheriff, 1);
  assert.equal(lost().do({ type: 'badge', seat: 1, target: 2 }).sleep().s.sheriff, 2);
  assert.equal(lost().do({ type: 'badge', seat: 1, target: null }).s.badgeLost, true);
  assert.equal(lost().sleep().s.badgeLost, true);
  t.do({ type: 'badge', seat: 1, target: 1 }).sleep();
  // 第二张也掉了：不能再给自己
  assert.equal(t.toSpeech().exile(1).alive(1), false);
  t.rejects({ type: 'badge', seat: 1, target: 1 }, 'badTarget').sleep();
  assert.equal(t.s.badgeLost, true);
});
test('完杀：掉光两张，守护和解药都无效，女巫看不到刀口；一局一次，掉过牌就不能用', () => {
  const t = start().to('wolves').do({ type: 'slaughter', seat: 7 }).rejects({ type: 'slaughter', seat: 7 }, 'alreadyDone');
  t.rejects({ type: 'slaughter', seat: 9 }, 'noSkill').knife(3).to('witch');
  assert.deepEqual(t.info(2)!.knives, []);
  t.dawn();
  assert.equal(t.alive(3), false);
  // 上面一张是猎人，照样能开枪
  t.next().do({ type: 'shoot', seat: 3, target: 5 });
  t.toSpeech().next().next().to('wolves').rejects({ type: 'slaughter', seat: 7 }, 'alreadyDone');
  start().toSpeech().exile(7).sleep().to('wolves').rejects({ type: 'slaughter', seat: 7 }, 'cardLost');
  const guarded = new Table('dualIdentity').do({ type: 'arrange', seat: 3, order: [1, 0] }).next().to('guard').do({ type: 'guard', seat: 3, target: 5 });
  assert.equal(guarded.to('wolves').do({ type: 'slaughter', seat: 7 }).knife(5).dawn().alive(5), false);
});
test('替罪羊：再次平票时由他出局；还没轮到这张牌就没用', () => {
  const t = new Table('dualIdentity').do({ type: 'arrange', seat: 4, order: [1, 0] }).next().toSpeech();
  tie(t, 1, 2);
  assert.deepEqual([t.last('exiled'), left(t, 4)], [{ day: 1, public: true, type: 'exiled', seat: 4, instead: true }, 1]);
  assert.equal(tie(start().toSpeech(), 1, 2).last('noExile')!.day, 1);
});
test('白痴翻牌不掉牌；这张牌之后掉了，第二张恢复投票', () => {
  const t = start().toSpeech().exile(4);
  assert.deepEqual([t.kind, left(t, 4)], ['night', 2]);
  t.knife(4).toSpeech().next().next().toSpeech().next();
  assert.ok(t.s.phase.kind === 'exileVote' && t.s.phase.voters.includes(4));
});
test('狼人自爆掉一张牌，立即入夜', () => {
  const t = start().toSpeech().do({ type: 'selfDestruct', seat: 7 });
  assert.equal(left(t, 7), 1);
  assert.equal(t.sleep().to('wolves').info(7)!.canSlaughter, false);
});
test('夜里掉牌还没公布就自爆：两次都算，彻底出局', () => {
  const t = start().knife(7).dawn().do({ type: 'selfDestruct', seat: 7 });
  assert.deepEqual([t.alive(7), t.s.players[6].out, t.last('nightDeaths')!.seats], [false, true, [7]]);
});
test('胜负：金宝宝全部彻底出局狼赢；场上没有狼牌好人赢', () => {
  const t = start();
  for (const x of [5, 6, 5, 6]) {
    if (t.kind !== 'night') t.toSpeech().next().next();
    assert.equal(t.s.winner, null);
    t.knife(x).dawn();
  }
  assert.equal(t.s.winner, 'wolf');
  while (t.kind !== 'ended') t.next();
  assert.deepEqual(t.s.winners, [7, 8, 9]);

  const g = start().toSpeech();
  for (const x of [7, 7, 8, 8, 9]) {
    g.exile(x).sleep().toSpeech();
    assert.equal(g.s.winner, null);
  }
  g.exile(9);
  assert.deepEqual([g.kind, g.s.winner, g.s.winners], ['ended', 'good', [1, 2, 3, 4, 5, 6]]);
  // 只针对预言家的计分不套用：投出狼照样加分
  assert.equal(score(g.s)[0].items.filter((x) => x.key === 'voteEnemy').length, 6);
});
test('狼牌先掉、剩下平民的人不再算威胁', () => {
  const g = new Table('dualIdentity').do({ type: 'arrange', seat: 8, order: [1, 0] }).next().toSpeech();
  for (const x of [7, 7, 9, 9]) g.exile(x).sleep().toSpeech();
  g.exile(8);
  assert.deepEqual([g.kind, g.s.winner, g.alive(8)], ['ended', 'good', true]);
});
test('自定义双身份板子写错会报出来', () => {
  const codes = (b: object) => boardProblems({ ...BOARDS.dualIdentity, ...b }).map((x) => x.code);
  assert.deepEqual(codes({}), []);
  assert.deepEqual(codes({ roles: [...BOARDS.dualIdentity.roles, 'seer'] }), ['badCards']);
  assert.deepEqual(codes({ roles: [...BOARDS.dualIdentity.roles, 'seer', 'copycat'] }), ['badCopies']);
  assert.deepEqual(codes({ mustDeal: ['nobody'] }), ['unknownCombo']);
  assert.deepEqual(boardProblems({ roles: ['wolf', 'seer', 'villager', 'copycat'] }).map((x) => x.code), ['badCopies']);
});
