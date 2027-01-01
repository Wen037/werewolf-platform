import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, engine, newGame, OPEN_EYES, nightInfo, type RoleName } from './api.ts';
import { Table } from './helpers.ts';
import { Play } from './play.ts';

const v = 'villager';
function learn(role: RoleName, other: RoleName = 'witch', sheriff = false) {
  return new Play([role, other, v, v, v, v, 'wolf', 'hiddenWolf', 'seer', 'wolf'], sheriff)
    .to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 1 });
}

test('学觉醒守卫：白天护到放逐结束，次夜不再保护', () => {
  const t = learn('awakenedGuard').day().do({ type: 'wardByDay', seat: 8, target: 4 }).vote(4);
  assert.equal(t.alive(4), true);
  assert.equal(t.seen('noExile').length, 1);
  assert.equal(t.night(2, 'wolves').knife(4).dawn().alive(4), false);
});

test('学定序王子：作废第一轮，重新发言和投票，不能再用', () => {
  const t = learn('sequencePrince').day().vote(4).do({ type: 'rewind', seat: 8 });
  assert.equal(t.step, 'plea');
  t.next().vote(7);
  assert.deepEqual([t.alive(4), t.alive(7)], [true, false]);
  t.night(2, 'wolves').day().vote(5).rejects({ type: 'rewind', seat: 8 }, 'alreadyDone');
});

test('学炼金魔女：白天用蛇救刀口，次夜用雾圈自己', () => {
  const t = learn('alchemist').knife(4).day().to('rescue').do({ type: 'revive', seat: 8, target: 4 }).next();
  assert.equal(t.alive(4), true);
  t.night(2, 'hiddenWolf').do({ type: 'mist', seat: 8, targets: [8, 4, 5] }).to('wolves');
  assert.deepEqual(nightInfo(t.s, 7)!.mist, [8, 4, 5]);
  t.rejects({ type: 'wolfVote', seat: 7, target: 6 }, 'outsideMist');
});

test('学侦探：翻牌夺徽，指定取代放逐', () => {
  const t = learn('detective', 'witch', true).to('signup').do({ type: 'signup', seat: 4, join: true }).day().do({ type: 'direction', seat: 4, clockwise: true }).do({ type: 'investigate', seat: 8 });
  assert.equal(t.s.sheriff, 8);
  assert.equal(t.seen('revealed')[0]!.role, 'detective');
  t.to('verdict').do({ type: 'accuse', seat: 8, target: 4 });
  assert.equal(t.alive(4), false);
  assert.equal(t.seen('exileVote').length, 0);
});

for (const seat of [1, 8]) test(`白痴翻牌后不能投也不能被投：座位 ${seat}`, () => {
  const t = learn('idiot').day().vote(seat);
  assert.ok(t.alive(seat));
  assert.equal(t.seen('idiotRevealed')[0]!.seat, seat);
  t.night(2, 'wolves').day().to('exileVote');
  t.rejects({ type: 'vote', seat, target: 4 }, 'cannotVote');
  t.rejects({ type: 'vote', seat: 4, target: seat }, 'badTarget');
});

for (const target of [4, 7]) test(`学警犬：侦探指定 ${target} 后得到当夜技能`, () => {
  const t = learn('dog', 'detective').day().do({ type: 'investigate', seat: 2 })
    .to('verdict').do({ type: 'accuse', seat: 2, target }).night(2, 'hiddenWolf');
  if (target === 4) {
    t.do({ type: 'bite', seat: 8, target: 5 }).dawn();
    assert.deepEqual(t.causes(5), ['bitten']);
  } else {
    t.do({ type: 'check', seat: 8, target: 5 });
    assert.equal(t.s.log.findLast((e) => e.type === 'check')!.result, 'good');
  }
});

test('学纯白或狼巫：次夜查到相应目标会出局', () => {
  const lady = learn('pureLady').night(2, 'hiddenWolf').do({ type: 'check', seat: 8, target: 7 }).dawn();
  assert.deepEqual(lady.causes(7), ['exposed']);
  const hex = learn('wolfWitch', 'pureLady').night(2, 'hiddenWolf').do({ type: 'check', seat: 8, target: 2 }).dawn();
  assert.deepEqual(hex.causes(2), ['hexed']);
});

test('学摄梦：夜里中刀时带走当晚梦游者', () => {
  const t = learn('dreamer').night(2, 'dreamer').do({ type: 'dream', seat: 1, target: 5 });
  t.to('hiddenWolf').do({ type: 'dream', seat: 8, target: 4 }).knife(8).dawn();
  assert.equal(t.alive(8), false);
  assert.deepEqual(t.causes(4), ['dreamed']);
});

test('学狼王：被毒和被决斗都不能开枪', () => {
  const poisoned = learn('wolfKing').to('witch').do({ type: 'poison', seat: 2, target: 8 }).to('skills');
  const dueled = learn('wolfKing', 'knight').day().do({ type: 'duel', seat: 2, target: 8 });
  for (const t of [poisoned, dueled]) {
    assert.equal(t.alive(8), false);
    assert.ok(!engine.exitStatus(t.s, 8)?.skills.includes('shoot'));
  }
});

test('最后一狼是血月使徒，自爆就结束，不多刀', () => {
  const t = new Play(['bloodMoon', 'witch', 'seer', v, v, v]).day().do({ type: 'selfDestruct', seat: 1 });
  assert.deepEqual([t.step, t.s.winner], ['ended', 'good']);
});

test('最后一狼是狼王，放逐后胜负已定，不能开枪', () => {
  const t = new Play(['wolfKing', 'witch', 'seer', v, v, v]).day().vote(1);
  assert.deepEqual([t.step, t.s.winner], ['ended', 'good']);
  assert.equal(engine.exitStatus(t.s, 1), null);
});

test('咒狐最后结算：末狼中毒同夜咒狐被查，咒狐单独赢', () => {
  const t = new Play(['wolf', 'witch', 'seer', 'curseFox', v, v, v]);
  t.to('witch').do({ type: 'poison', seat: 2, target: 1 }).to('seer').do({ type: 'check', seat: 3, target: 4 }).dawn();
  assert.deepEqual([t.s.winner, t.s.winners], ['fox', [4]]);
});

test('最后一神中刀，咒狐同夜中毒时仍最后结算', () => {
  const t = new Play(['wolf', 'witch', 'curseFox', v, v, v]);
  t.knife(2).to('witch').do({ type: 'poison', seat: 2, target: 3 }).dawn();
  assert.deepEqual([t.s.winner, t.s.winners], ['fox', [3]]);
});

test('狼王被首夜恐惧，狼队不能刀，被毒也不能开枪', () => {
  const t = new Play(['nightmare', 'wolfKing', 'witch', 'seer', v, v, v, 'wolf']);
  t.do({ type: 'fear', seat: 1, target: 2 }).to('wolves').rejects({ type: 'wolfVote', seat: 8, target: 4 }, 'sealed');
  t.to('witch').do({ type: 'poison', seat: 3, target: 2 }).to('skills');
  assert.equal(t.alive(2), false);
  assert.deepEqual(engine.exitStatus(t.s, 2), { skills: [], blocked: ['sealed', 'poison'] });
});

test('定序王子是警长，翻牌重投后保留警徽', () => {
  const t = new Play(['sequencePrince', 'seer', v, v, v, v, 'wolf', 'wolf'], true);
  t.to('signup').do({ type: 'signup', seat: 1, join: true }).day();
  assert.equal(t.s.sheriff, 1);
  t.vote(1).do({ type: 'rewind', seat: 1 }).next().vote(7);
  assert.equal(t.alive(1), true);
  assert.equal(t.s.sheriff, 1);
});

test('乌鸦夜里出局，诅咒不算竞选票，放逐平票重投仍算', () => {
  const t = new Play(['crow', 'seer', v, v, v, v, 'wolf', 'wolf'], true);
  t.knife(1).to('crow').do({ type: 'curse', seat: 1, target: 4 });
  t.to('signup').do({ type: 'signup', seat: 3, join: true }, { type: 'signup', seat: 4, join: true });
  t.to('sheriffVote').do({ type: 'vote', seat: 5, target: 3 }).next().day();
  assert.equal(t.s.sheriff, 3);
  assert.equal(t.alive(1), false);
  t.to('exileVote').do({ type: 'vote', seat: 5, target: 6 }).next();
  assert.equal(t.step, 'exilePk');
  t.to('exileVote').next();
  assert.equal(t.alive(4), false);
  assert.equal(t.seen('exileVote').length, 2);
});

test('魔术师交换后守护和解药都跟随号码，同守同救仍出局', () => {
  for (const shield of [true, false]) for (const save of [true, false]) {
    const t = new Play(['magician', 'guard', 'witch', v, v, v, 'wolf', 'wolf']);
    t.do({ type: 'swap', seat: 1, targets: [4, 5] });
    if (shield) t.to('guard').do({ type: 'guard', seat: 2, target: 4 });
    t.knife(4).to('witch');
    assert.deepEqual(nightInfo(t.s, 3)!.knives, [4]);
    if (save) t.do({ type: 'save', seat: 3, target: 4 });
    assert.deepEqual([t.dawn().alive(4), t.alive(5)], [true, shield !== save]);
  }
});

test('河豚带走投自己的狼美人，魅惑对象跟着殉情', () => {
  const t = new Play(['pufferfish', 'seer', v, v, v, v, 'wolf', 'wolfBeauty']);
  t.to('wolfBeauty').do({ type: 'charm', seat: 8, target: 4 }).day().vote(1, 8);
  t.to('dusk').do({ type: 'sting', seat: 1 });
  assert.deepEqual(t.causes(8), ['stung']);
  assert.deepEqual(t.causes(4), ['lovesick']);
});

test('未明之雾可以圈自己和被封锁者，狼刀仍只限圈内', () => {
  const t = new Play(['alchemist', 'witch', v, v, v, v, 'wolf', 'eclipseConsort']);
  t.to('eclipseConsort').do({ type: 'eclipse', seat: 8, target: 4 });
  t.to('alchemist').do({ type: 'mist', seat: 1, targets: [1, 4, 5] }).to('wolves');
  assert.deepEqual(nightInfo(t.s, 7)!.mist, [1, 4, 5]);
  t.rejects({ type: 'wolfVote', seat: 7, target: 6 }, 'outsideMist').knife(4);
});

test('狼巫第二夜查纯白，守卫和解药均挡不住查杀', () => {
  for (const shield of [true, false]) {
    const t = new Play(['pureLady', 'guard', 'witch', v, v, v, 'wolf', 'wolfWitch']);
    t.night(2, 'guard');
    if (shield) t.do({ type: 'guard', seat: 2, target: 1 });
    t.knife(1).to('wolfWitch').do({ type: 'check', seat: 8, target: 1 });
    if (!shield) t.to('witch').do({ type: 'save', seat: 3, target: 1 });
    assert.deepEqual(t.dawn().causes(1), ['hexed']);
  }
});

test('白狼王被放逐、中刀、被毒都不能带人', () => {
  const start = () => new Play(['whiteWolfKing', 'witch', 'seer', v, v, v, 'wolf', 'wolf']);
  for (const t of [start().day().vote(1), start().knife(1).to('skills'),
    start().to('witch').do({ type: 'poison', seat: 2, target: 1 }).to('skills')]) {
    assert.equal(t.alive(1), false);
    assert.equal(engine.exitStatus(t.s, 1), null);
    assert.equal(t.seen('take').length, 0);
  }
});

test('白狼王自爆带走被守护的人，目标留下', () => {
  const t = new Play(['whiteWolfKing', 'awakenedGuard', 'seer', v, v, v, 'wolf', 'wolf']);
  t.to('awakenedGuard').do({ type: 'guard', seat: 2, target: 4 }).day().do({ type: 'boomTake', seat: 1, target: 4 });
  assert.deepEqual([t.alive(1), t.alive(4)], [false, true]);
  assert.equal(t.seen('take').length, 0);
});

test('顶盾挡狼刀、枪击，白天放逐也留下', () => {
  const t = new Play(['phantomKing', 'hunter', 'witch', v, v, v, 'wolf', 'wolf']);
  const cloak = { type: 'cloak', seat: 1 };
  const shot = new Play(t.s).knife(2).to('phantomKing').do(cloak).to('skills').do({ type: 'shoot', seat: 2, target: 1 });
  assert.ok(shot.alive(1));
  assert.ok(t.knife(1).to('phantomKing').do(cloak).day().vote(1).alive(1));
});

test('夜间顺序：限制狼刀在单独行动的狼之前，幸运儿最后', () => {
  const order: readonly string[] = content.nightOrder;
  const groups = [
    ['nightmare', 'magician', 'eclipseConsort', 'merchant', 'lonelyGirl'],
    ['guard', 'awakenedGuard', 'dreamer', 'dancer'], ['alchemist', 'foxKit'],
    ['hiddenWolf', 'armorWolf', 'treasureMaster', 'gargoyle', 'masker'],
    ['wolves', 'witch', 'witcher', 'dog'], ['seer', 'mirror', 'pureLady', 'gravekeeper'],
    ['hunter'], ['crow', 'ravenClaw', 'lucky'],
  ];
  let last = -1;
  for (const step of groups.flat()) {
    assert.ok(order.indexOf(step) > last, step);
    last = order.indexOf(step);
  }
});

test('盗宝大师选狼或民均没有技能，不能自爆', () => {
  for (const choice of ['wolf', 'villager']) {
    const t = new Table('treasure').to('treasureMaster').do({ type: 'pickCard', seat: 12, choice });
    assert.deepEqual(t.s.players[11]!.granted, []);
    t.toSpeech().rejects({ type: 'selfDestruct', seat: 12 }, 'noSkill');
  }
});

test('平民没有夜间行动，白天可以独自投出一狼', () => {
  const t = new Play(['seer', 'witch', v, v, v, v, 'wolf', 'wolf']);
  while (t.s.phase.kind === 'night') {
    assert.equal(nightInfo(t.s, 4), null);
    t.next();
  }
  assert.equal(t.vote(7, 4).alive(7), false);
});

test('复刻牌与预言家配对时实际可以查验', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const s = newGame({ board: 'dualIdentity', seed });
    const copy = s.players.find(p => p.cards.some(c => c.copied) && p.cards.some(c => !c.copied && c.role === 'seer'));
    if (!copy) continue;
    assert.deepEqual(copy.cards.map(c => c.role), ['seer', 'seer']);
    const target = copy.seat === 1 ? 2 : 1;
    const t = new Play(s).to('seer').do({ type: 'check', seat: copy.seat, target });
    assert.equal(t.s.log.findLast(e => e.type === 'check')!.target, target);
    return;
  }
  assert.fail('没有发到复刻预言家');
});

test('觉醒守卫即使没守过也不能在平票发言时守', () => {
  const t = new Play(['awakenedGuard', 'seer', v, v, v, v, 'wolf', 'wolf']);
  t.to('exileVote').do({ type: 'vote', seat: 3, target: 4 }, { type: 'vote', seat: 6, target: 5 }).next();
  assert.equal(t.step, 'exilePk');
  t.rejects({ type: 'wardByDay', seat: 1, target: 4 }, 'notNow');
});

test('模仿狼王，带刀时双刀，女巫只能救一个', () => {
  const t = new Play(['wolfKing', 'witch', v, v, v, v, 'wolf', 'hiddenWolf']);
  t.to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 1 }).day().vote(7).night(2, 'wolves').day().vote(1);
  t.night(3, 'hiddenWolf').do({ type: 'extraKnife', seat: 8, target: 5 }).to('wolves').do({ type: 'knife', seat: 8, target: 6 }).to('witch');
  assert.deepEqual(nightInfo(t.s, 2)!.knives, [5, 6]);
  t.do({ type: 'save', seat: 2, target: 5 }).rejects({ type: 'save', seat: 2, target: 6 }, 'alreadyDone').dawn();
  assert.deepEqual([t.alive(5), t.alive(6)], [true, false]);
});

test('白痴警长翻牌后交徽，作为最后一神留在场上', () => {
  const t = new Play(['idiot', v, v, v, v, v, 'wolf', 'wolf'], true);
  t.to('signup').do({ type: 'signup', seat: 1, join: true }).day().vote(1)
    .do({ type: 'badge', seat: 1, target: 5 }).night(2, 'wolves').day();
  assert.deepEqual([t.s.sheriff, t.alive(1), t.s.winner], [5, true, null]);
});

test('蒙面人连续梦游，发言结束才出局', () => {
  const t = new Play(['dreamer', 'maskedMan', v, v, v, v, 'wolf', 'wolf']);
  const dream = { type: 'dream', seat: 1, target: 2 };
  t.to('dreamer').do(dream).night(2, 'dreamer').do(dream).day();
  assert.equal(t.alive(2), true);
  assert.deepEqual(t.s.unannounced, []);
  t.next();
  assert.equal(t.alive(2), false);
  assert.equal(t.seen('woundedLeaves').length, 1);
});

test('守墓人不看自爆和决斗，开枪不覆盖被投出的猎人', () => {
  const start = () => new Play(['gravekeeper', 'knight', 'hunter', v, v, v, 'wolf', 'wolf']).day();
  for (const t of [start().do({ type: 'selfDestruct', seat: 7 }), start().do({ type: 'duel', seat: 2, target: 7 })]) {
    assert.deepEqual(nightInfo(t.night(2, 'gravekeeper').s, 1), { exiled: null, side: null });
  }
  const shot = start().vote(3).do({ type: 'shoot', seat: 3, target: 7 }).night(2, 'gravekeeper');
  assert.deepEqual(nightInfo(shot.s, 1), { exiled: 3, side: 'good' });
});

test('转化平民被放逐，守墓人看到狼人', () => {
  const t = new Table('awakenedGargoyle').to('awakened').do({ type: 'convert', seat: 12, target: 9 });
  t.toSpeech().exile(9).sleep().to('gravekeeper');
  assert.deepEqual(t.info(5), { exiled: 9, side: 'wolf' });
});

test('学来的换位不改变已经生效的守护', () => {
  const t = learn('magician', 'guard').night(2, 'guard').do({ type: 'guard', seat: 2, target: 4 });
  t.to('hiddenWolf').do({ type: 'swap', seat: 8, targets: [4, 5] }).knife(5).dawn();
  assert.deepEqual([t.alive(4), t.alive(5)], [true, true]);
});

test('警犬查验咒狐，咒狐出局', () => {
  const t = new Play(['dog', 'detective', 'curseFox', v, v, v, 'wolf', 'wolf']).day();
  t.do({ type: 'investigate', seat: 2 }).to('verdict').do({ type: 'accuse', seat: 2, target: 7 })
    .night(2, 'dog').do({ type: 'check', seat: 1, target: 3 }).dawn();
  assert.equal(t.alive(3), false);
});

test('觉醒爪击猎人能开枪、白猫留下、咒狐出局', () => {
  const hit = (role: RoleName) => new Play([role, 'seer', v, v, v, v, 'ravenClaw', 'wolf'])
    .night(2, 'ravenClaw').do({ type: 'ravenClaw', seat: 7, target: 1 });
  assert.equal(hit('hunter').to('skills').do({ type: 'shoot', seat: 1, target: 4 }).alive(4), false);
  assert.equal(hit('whiteCat').day().alive(1), true);
  assert.equal(hit('curseFox').day().alive(1), false);
});

test('商人送的守护挡不住毒药', () => {
  const t = new Table('merchant').do({ type: 'gift', seat: 4, target: 5, choice: 'guard' });
  t.to('witch').do({ type: 'poison', seat: 2, target: 6 }).to('lucky').do({ type: 'guard', seat: 5, target: 6 });
  assert.equal(t.dawn().alive(6), false);
});

test('河豚只带走重投时投自己的人', () => {
  const t = new Play(['sequencePrince', 'pufferfish', v, v, v, v, 'wolf', 'wolf']);
  t.vote(2, 4).do({ type: 'rewind', seat: 1 }).next().vote(2, 5).to('dusk').do({ type: 'sting', seat: 2 });
  assert.deepEqual([t.alive(4), t.alive(5)], [true, false]);
});

test('盗宝大师选蒙面人作为最后一狼，被枪击立即出局', () => {
  const t = new Table('treasure', { dead: [3, 9, 10, 11] }).assign(3, 'dreamer');
  t.s.buried = ['maskedMan', 'villager', 'wolf'];
  t.to('treasureMaster').do({ type: 'pickCard', seat: 12, choice: 'maskedMan' });
  t.toSpeech().exile(4).do({ type: 'shoot', seat: 4, target: 12 });
  assert.deepEqual([t.alive(12), t.s.winner], [false, 'good']);
});

test('谍影重重首日无警长，未睁眼的白痴被放逐不能翻牌', () => {
  const t = new Table('guessRoles').assign(1, 'idiot');
  assert.deepEqual([t.s.round, t.kind, t.s.sheriff], [0, 'speech', null]);
  assert.ok(t.s.speaking);
  assert.equal(t.exile(1).alive(1), false);
});

test('谍影重重猜中狼人就知道自己的具体身份，只认已经睁眼的队友', () => {
  const t = new Table('guessRoles').assign(7, 'wolfKing').exile(4).sleep().to('wolves');
  t.do({ type: OPEN_EYES, seat: 7 });
  assert.deepEqual(engine.hand(t.s, 7).cards.map(c => c.role), ['wolfKing']);
  assert.deepEqual(t.info(7)!.teammates, [7]);
  t.do({ type: OPEN_EYES, seat: 9 });
  assert.deepEqual(t.info(7)!.teammates, [7, 9]);
});

test('谍影重重第二夜才猜中混血儿，当夜可以选榜样', () => {
  const t = new Table('guessRoles').assign(6, 'lonelyGirl');
  t.s.steps = ['lonelyGirl', ...t.s.steps];
  t.exile(4).sleep().to('lonelyGirl').next().toSpeech().exile(5).sleep().to('lonelyGirl');
  assert.equal(t.s.round, 2);
  t.do({ type: OPEN_EYES, seat: 6 }).do({ type: 'worship', seat: 6, target: 7 });
  assert.equal(t.last('worship')!.target, 7);
});
