// 后加的六个板子：狼王魔术师、灯影预言家、觉醒石像鬼、血月猎魔人、梦魇守卫、奇迹商人
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOARDS, content, engine, type RoleName } from './api.ts';
import { GuardSkill } from '../src/content/skills/guards.ts';
import { Match } from '../src/core/match.ts';
import { Table } from './helpers.ts';

/** 白天什么都不做，进入下一夜 */
const nextNight = (t: Table) => t.toSpeech().next().next();

test('双身份和谍影重重 9 人，其余 15 个板子都是 12 人', () => {
  const { dualIdentity, guessRoles, ...others } = BOARDS;
  assert.deepEqual([Object.keys(others).length, dualIdentity.roles.length / dualIdentity.cardsEach, guessRoles.roles.length], [15, 9, 9]);
  for (const [id, b] of Object.entries(others)) assert.equal(b.roles.length, 12, id);
});

// ── 狼王魔术师：4 魔术师 ──
const swap = (a: number, b: number, t = new Table('magician')) => t.do({ type: 'swap', seat: 4, targets: [a, b] });
test('魔术师换 3 和 5：狼刀 5，女巫看到 5，不救则 3 出局，救 5 就都不出局', () => {
  const t = swap(3, 5).knife(5).to('witch');
  assert.deepEqual(t.info(2)!.knives, [5]);
  const saved = new Table('magician');
  saved.s = t.s;
  assert.deepEqual([saved.do({ type: 'save', seat: 2, target: 5 }).dawn().alive(3), saved.alive(5)], [true, true]);
  t.dawn();
  assert.deepEqual([t.alive(3), t.alive(5)], [false, true]);
});
test('换号码后，毒和查验落在另一个人身上；第二天恢复', () => {
  const t = swap(5, 9).to('witch').do({ type: 'poison', seat: 2, target: 5 }).to('seer').do({ type: 'check', seat: 1, target: 5 });
  assert.equal(t.last('check')!.result, 'wolf');
  t.dawn();
  assert.deepEqual([t.alive(5), t.alive(9)], [true, false]);
  nextNight(t).to('seer').do({ type: 'check', seat: 1, target: 5 });
  assert.equal(t.last('check')!.result, 'good');
});
test('每人一局只能被换一次，可以换自己；自救按号码算', () => {
  const t = nextNight(swap(4, 5)).to('magician').rejects({ type: 'swap', seat: 4, targets: [5, 6] }, 'alreadySwapped');
  t.rejects({ type: 'swap', seat: 4, targets: [6, 6] }, 'badTarget').do({ type: 'swap', seat: 4, targets: [2, 6] });
  // 女巫 2 和 6 互换，狼刀 6：落在女巫身上，她能救 6 号
  t.knife(6).to('witch').do({ type: 'save', seat: 2, target: 6 }).dawn();
  assert.equal(t.alive(2), true);
  // 狼刀 2：号码是她自己的，不能救
  swap(2, 6).knife(2).to('witch').rejects({ type: 'save', seat: 2, target: 2 }, 'cannotSaveSelf');
});

// ── 灯影预言家：1 预言家 4 骑士 5 灯影 ──
test('灯影：看到自己是预言家，结果相反；算平民', () => {
  const start = () => new Table('lampSeer');
  assert.deepEqual([engine.selfRole(start().s, 5), engine.selfRole(start().s, 1)], ['seer', 'seer']);
  assert.deepEqual(Object.keys(start().toTurn(5).info(5)!), Object.keys(start().toTurn(1).info(1)!));
  const check = (seat: number, target: number) => start().toTurn(seat).do({ type: 'check', seat, target }).last('check')!.result;
  assert.deepEqual([check(5, 9), check(1, 9), check(5, 6), check(1, 5)], ['good', 'wolf', 'wolf', 'good']);
  // 屠民需要他出局
  const end = new Table('lampSeer', { dead: [6, 7, 8] });
  assert.equal(end.knife(5).dawn().s.winner, 'wolf');
});
test('灯影：骑士决斗他，骑士出局；身份已公开的人不能查', () => {
  const t = new Table('lampSeer').toSpeech().do({ type: 'duel', seat: 4, target: 5 });
  assert.deepEqual([t.alive(4), t.alive(5)], [false, true]);
  t.next().next().next().toTurn(1).rejects({ type: 'check', seat: 1, target: 5 }, 'alreadyKnown');
});
test('灯影：预言家1、预言家2 先后睁眼，谁先是开局随机的，整局不变；出局后时段照走', () => {
  const first = new Set<number>();
  for (let seed = 1; seed <= 20; seed++) {
    const t = new Table('lampSeer', { seed });
    assert.deepEqual(t.s.steps.slice(-2), ['seer1', 'seer2']);
    const [a, b] = ['seer1', 'seer2'].map((id) => t.s.turns[id].seat);
    assert.deepEqual([a, b].sort(), [1, 5]);
    first.add(a);
    assert.deepEqual([engine.myTurn(t.s, a), engine.myTurn(t.s, b), engine.myTurn(t.s, 2)], [{ step: 'seer', number: 1 }, { step: 'seer', number: 2 }, null]);
    t.to('seer1');
    assert.deepEqual(engine.nightStep(t.s), { step: 'seer', number: 1 });
    assert.ok(t.info(a) && t.info(b) === null);
    t.rejects({ type: 'check', seat: b, target: 9 }, 'notYourTurn').next();
    assert.ok(t.info(b) && t.info(a) === null);
    if (seed > 1) continue;
    t.toSpeech().exile(a).sleep().to('seer1');
    assert.deepEqual([t.info(a), t.info(b)], [null, null]);
    assert.equal(t.next().step, 'seer2');
  }
  assert.equal(first.size, 2);
  // 只有一个预言家的板子不变
  const one = new Table('classic').to('seer');
  assert.deepEqual([one.s.turns, engine.nightStep(one.s), engine.myTurn(one.s, 11)], [{}, { step: 'seer', number: null }, null]);
});
test('本人今晚做了什么：当晚看得到结果，天亮就没有；别人看不到', () => {
  const t = new Table('mirror').do({ type: 'mimic', seat: 12, target: 3 });
  assert.deepEqual(engine.myActions(t.s, 12), [{ type: 'mimic', targets: [3], result: 'hunter', choice: undefined }]);
  t.to('mirror').do({ type: 'check', seat: 1, target: 9 }).knife(5).to('witch').do({ type: 'save', seat: 2, target: 5 });
  assert.deepEqual(engine.myActions(t.s, 1), [{ type: 'check', targets: [9], result: 'wolf', choice: undefined }]);
  assert.deepEqual(engine.myActions(t.s, 2).map((x) => [x.type, x.targets]), [['save', [5]]]);
  assert.deepEqual(engine.myActions(t.s, 5), []);
  t.dawn();
  assert.deepEqual(engine.myActions(t.s, 2), []);
  // 换过号码的，只显示自己选的号码
  const m = new Table('magician').do({ type: 'swap', seat: 4, targets: [5, 9] }).to('seer').do({ type: 'check', seat: 1, target: 5 });
  assert.deepEqual([engine.myActions(m.s, 4)[0].targets, engine.myActions(m.s, 1)], [[5, 9], [{ type: 'check', targets: [5], result: 'wolf', choice: undefined }]]);
});
test('预言家可以每晚重复查同一人，并看到以前的结果', () => {
  const t = new Table('classic').to('seer').do({ type: 'check', seat: 11, target: 4 });
  nextNight(t).to('seer');
  assert.deepEqual(t.info(11)!.checked, [{ seat: 4, result: 'wolf', night: 1 }]);
  t.do({ type: 'check', seat: 11, target: 4 });
});

test('魔术师换了女巫：看号码。3 号女巫，狼刀 3，换 3 和 5', () => {
  const start = () => {
    const t = new Table('magician');
    t.assign(2, 'hunter').assign(3, 'witch');
    return swap(3, 5, t).knife(3).to('witch');
  };
  const t = start();
  assert.deepEqual([t.info(3)!.knives, t.info(3)!.canSave], [[3], []]);
  t.rejects({ type: 'save', seat: 3, target: 3 }, 'cannotSaveSelf');
  assert.deepEqual(start().dawn().s.unannounced, [5]);
  assert.deepEqual(start().do({ type: 'poison', seat: 3, target: 8 }).dawn().s.unannounced, [5, 8]);
  const both = start().do({ type: 'poison', seat: 3, target: 5 }).dawn();
  assert.deepEqual([both.s.unannounced, both.causes(3), both.causes(5)], [[3, 5], ['poison'], ['knife']]);
});

// ── 觉醒石像鬼：4 守卫 5 守墓人 6–9 民 10、11 狼 12 觉醒石像鬼 ──
const convert = (target: number, dead: number[] = []) => new Table('awakenedGargoyle', { dead }).to('awakened').do({ type: 'convert', seat: 12, target });
test('转化：只能选狼的邻座；不选则随机；首夜查为好人，次日起为狼', () => {
  const t = new Table('awakenedGargoyle').to('awakened');
  assert.deepEqual(t.info(12)!.canConvert, [1, 9]);
  t.rejects({ type: 'convert', seat: 12, target: 5 }, 'notNextToWolf').rejects({ type: 'convert', seat: 12, target: 10 }, 'notWolf');
  assert.ok([1, 9].includes(t.dawn().last('converted')!.target as number));
  const c = convert(9).to('seer').do({ type: 'check', seat: 1, target: 9 });
  assert.equal(c.last('check')!.result, 'good');
  nextNight(c).to('seer').do({ type: 'check', seat: 1, target: 9 });
  assert.equal(c.last('check')!.result, 'wolf');
  c.toSpeech().rejects({ type: 'selfDestruct', seat: 9 }, 'noSkill').exile(9).sleep().to('gravekeeper');
  assert.equal(c.info(5)!.side, 'wolf');
});
test('转化者：狼队出局前用原技能，之后失去原技能并带刀；好人要让他也出局才赢', () => {
  const t = convert(1).to('seer').do({ type: 'check', seat: 1, target: 9 }); // 预言家被转化
  nextNight(t).to('seer').do({ type: 'check', seat: 1, target: 9 });
  for (const x of [10, 11, 12]) Object.assign(t.s.players[x - 1], { alive: false, out: true });
  nextNight(t).to('wolves');
  assert.equal(t.s.winner, null);
  assert.deepEqual(engine.armed(t.s, 1), { team: [10, 11, 12] });
  assert.deepEqual(t.info(1), { knife: true });
  t.do({ type: 'knife', seat: 1, target: 6 }).to('seer').rejects({ type: 'check', seat: 1, target: 9 }, 'notYourTurn');
  t.toSpeech();
  assert.equal(t.alive(6), false);
  t.exile(1);
  assert.equal(t.s.winner, 'good');
});
test('觉醒石像鬼自己的邻座也能选：狼在 1、6，石像鬼在 9', () => {
  const t = new Table('awakenedGargoyle');
  const old = t.s.players.map((p) => p.role);
  const others = old.filter((r) => r !== 'wolf' && r !== 'awakenedGargoyle');
  for (const p of t.s.players) t.assign(p.seat, p.seat === 9 ? 'awakenedGargoyle' : [1, 6].includes(p.seat) ? 'wolf' : others.shift()!);
  assert.deepEqual(t.to('awakened').info(9)!.canConvert, [2, 5, 7, 8, 10, 12]);
});
test('女巫被转化：当晚照常救人，天亮后、上警前才知道', () => {
  const t = new Table('awakenedGargoyle', { seed: 3 });
  // 让女巫坐在狼的邻座
  t.assign(1, 'witch').assign(2, 'seer');
  t.knife(7).to('awakened').do({ type: 'convert', seat: 12, target: 1 }).to('witch');
  assert.deepEqual([engine.turnedTo(t.s, 1), t.info(1)!.canSave, JSON.stringify(t.info(1)).includes('wolf')], [null, [7], false]);
  t.do({ type: 'save', seat: 1, target: 7 }).dawn();
  assert.equal(t.kind, 'signup');
  assert.deepEqual([t.alive(7), engine.turnedTo(t.s, 1), engine.turnedTo(t.s, 7)], [true, 'wolf', null]);
});
test('转化者是平民：屠民不需要他出局', () => {
  assert.equal(convert(9, [6, 7]).dawn().s.winner, null);
  const t = new Table('awakenedGargoyle', { dead: [6, 7] }).knife(8).to('awakened').do({ type: 'convert', seat: 12, target: 9 }).dawn();
  assert.equal(t.s.winner, 'wolf');
});

// ── 血月猎魔人：3 白痴 4 猎魔人 12 血月使徒 ──
test('血月使徒自爆：翻牌，当晚好人技能全封，狼队照常刀人；下一夜恢复', () => {
  const t = new Table('bloodMoon').toSpeech().do({ type: 'selfDestruct', seat: 12 }).sleep();
  assert.equal(t.last('revealed')!.role, 'bloodMoon');
  t.to('witcher').rejects({ type: 'hunt', seat: 4, target: 9 }, 'sealed');
  assert.deepEqual(t.info(4), { sealed: true });
  t.s = new Table('bloodMoon').toSpeech().do({ type: 'selfDestruct', seat: 12 }).sleep().s;
  t.knife(5).to('witch').rejects({ type: 'save', seat: 2, target: 5 }, 'sealed').to('seer').rejects({ type: 'check', seat: 1, target: 9 }, 'sealed');
  assert.equal(t.dawn().alive(5), false);
  nextNight(t).to('seer').do({ type: 'check', seat: 1, target: 9 });
});
test('血月使徒是最后一狼被放逐：翻牌、多活一夜、还能刀人，好人技能照常；天亮出局', () => {
  const t = new Table('bloodMoon', { dead: [9, 10, 11] }).toSpeech().exile(12);
  assert.deepEqual([t.alive(12), t.kind, t.s.winner, t.last('revealed')!.seat], [true, 'night', null, 12]);
  t.knife(5).to('seer').do({ type: 'check', seat: 1, target: 6 }).dawn();
  assert.deepEqual([t.s.winner, t.last('nightDeaths')!.seats, t.kind], ['good', [5, 12], 'ended']);
  // 那一夜先刀到最后一民，狼胜
  const wolf = new Table('bloodMoon', { dead: [5, 6, 7, 9, 10, 11] }).toSpeech().exile(12).knife(8).dawn();
  assert.equal(wolf.s.winner, 'wolf');
  // 还有别的狼时，正常出局
  assert.equal(new Table('bloodMoon').toSpeech().exile(12).alive(12), false);
  // 最后一狼自爆，好人胜
  assert.equal(new Table('bloodMoon', { dead: [9, 10, 11] }).toSpeech().do({ type: 'selfDestruct', seat: 12 }).s.winner, 'good');
});
test('猎魔人：第二夜起；猎到狼狼出局，猎到好人自己出局；不怕毒', () => {
  const hunt = (target: number) => nextNight(new Table('bloodMoon').to('witcher').rejects({ type: 'hunt', seat: 4, target: 9 }, 'notThisNight'))
    .to('witcher').do({ type: 'hunt', seat: 4, target }).dawn().last('nightDeaths')!.seats;
  assert.deepEqual([hunt(9), hunt(5)], [[9], [4]]);
  assert.equal(new Table('bloodMoon').to('witch').do({ type: 'poison', seat: 2, target: 4 }).dawn().alive(4), true);
});

// ── 梦魇守卫：3 猎人 4 守卫 12 梦魇 ──
const fear = (target: number, t = new Table('nightmare')) => t.do({ type: 'fear', seat: 12, target });
test('恐惧：对方当晚不能用技能并得到提示；不能连续两晚选同一人；第二夜起不能选队友', () => {
  const t = fear(1).to('seer').rejects({ type: 'check', seat: 1, target: 9 }, 'sealed');
  assert.deepEqual(t.info(1), { sealed: true });
  nextNight(t).to('nightmare').rejects({ type: 'fear', seat: 12, target: 1 }, 'sameTargetTwice').rejects({ type: 'fear', seat: 12, target: 9 }, 'notTeammate');
  t.do({ type: 'fear', seat: 12, target: 4 }).to('seer').do({ type: 'check', seat: 1, target: 9 });
});
test('首夜恐惧到狼：整个狼队当晚不能刀人', () => {
  const t = fear(9).to('wolves').rejects({ type: 'wolfVote', seat: 10, target: 5 }, 'sealed');
  assert.equal(t.info(10)!.sealed, true);
  assert.deepEqual(t.dawn().s.unannounced, []);
});
test('被恐惧的猎人：夜里中刀不能开枪，白天被放逐可以', () => {
  const night = fear(3).knife(3).dawn().next();
  assert.equal(night.kind, 'skills');
  night.rejects({ type: 'shoot', seat: 3, target: 9 }, 'noSkill');
  const day = fear(3).toSpeech().exile(3).do({ type: 'shoot', seat: 3, target: 9 });
  assert.equal(day.alive(9), false);
});
test('两瓶药都用完的女巫，不知道自己被恐惧', () => {
  const t = nextNight(new Table('nightmare').knife(5).to('witch').do({ type: 'save', seat: 2, target: 5 }));
  nextNight(t.to('witch').do({ type: 'poison', seat: 2, target: 9 }));
  fear(2, t).to('witch');
  assert.equal(t.info(2)!.sealed, undefined);
});

// ── 奇迹商人：1 预 2 女 3 守 4 商人 ──
const gift = (target: number, choice: string, t = new Table('merchant')) => t.do({ type: 'gift', seat: 4, target, choice });
test('幸运儿：全场行动完才用；女巫先看刀口、用药，再用盾；盾和解药重叠就奶死', () => {
  const t = gift(2, 'guard').knife(5).to('witch');
  assert.equal(t.s.steps.at(-1), 'lucky');
  assert.deepEqual(t.info(2)!.knives, [5]);
  t.do({ type: 'save', seat: 2, target: 5 }).to('lucky');
  assert.equal(t.info(2)!.gift, 'guard');
  assert.equal(t.info(1), null);
  const both = new Table('merchant');
  both.s = t.s;
  assert.equal(both.do({ type: 'guard', seat: 2, target: 5 }).dawn().alive(5), false);
  assert.equal(t.do({ type: 'guard', seat: 2, target: 6 }).dawn().alive(5), true);
});
test('奇迹商人行动完，全员看手机确认自己是不是幸运儿；送给狼时谁都不是', () => {
  const t = gift(5, 'poison').next();
  assert.equal(t.step, 'luckyNotice');
  assert.deepEqual([t.info(5), t.info(4), t.info(9)], [{ lucky: 'poison' }, { lucky: null }, { lucky: null }]);
  t.rejects({ type: 'poison', seat: 5, target: 9 }, 'notYourTurn');
  assert.deepEqual(gift(9, 'poison').next().info(9), { lucky: null });
});
test('幸运儿的技能只有一次，可以留到以后；原技能照常', () => {
  const t = gift(1, 'check').to('seer').do({ type: 'check', seat: 1, target: 9 }).to('lucky').rejects({ type: 'check', seat: 1, target: 9 }, 'sameTargetTwice');
  nextNight(t).to('seer').do({ type: 'check', seat: 1, target: 10 }).to('lucky').do({ type: 'check', seat: 1, target: 5 });
  nextNight(t).to('lucky').rejects({ type: 'check', seat: 1, target: 6 }, 'giftUsed');
  // 平民也能收到
  const p = gift(5, 'poison').to('lucky').do({ type: 'poison', seat: 5, target: 9 }).dawn();
  assert.equal(p.alive(9), false);
  // 守卫：同一晚、连续两晚都不能守同一人
  const g = gift(3, 'guard').to('guard').do({ type: 'guard', seat: 3, target: 5 }).to('lucky').rejects({ type: 'guard', seat: 3, target: 5 }, 'sameTargetTwice');
  nextNight(g).to('lucky').rejects({ type: 'guard', seat: 3, target: 5 }, 'sameTargetTwice');
});
test('女巫收到毒：同一晚可以用两瓶，但不能毒同一人', () => {
  const t = gift(2, 'poison').to('witch').do({ type: 'poison', seat: 2, target: 9 }).to('lucky').rejects({ type: 'poison', seat: 2, target: 9 }, 'sameTargetTwice');
  t.do({ type: 'poison', seat: 2, target: 10 }).dawn();
  assert.deepEqual([t.alive(9), t.alive(10)], [false, false]);
});
test('送给狼：狼得不到，商人天亮出局，守护和解药都救不了；第二夜不能再送', () => {
  const t = gift(9, 'poison').to('guard').do({ type: 'guard', seat: 3, target: 4 }).to('lucky');
  assert.equal(t.info(9), null);
  assert.deepEqual(t.dawn().last('nightSettled')!.dead, [{ seat: 4, causes: ['traded'] }]);
  nextNight(gift(5, 'check')).to('merchant').rejects({ type: 'gift', seat: 4, target: 6, choice: 'check' }, 'notThisNight');
  new Table('merchant').rejects({ type: 'gift', seat: 4, target: 5, choice: 'shoot' }, 'badChoice');
});

test('狩猎和商人送错：普通守卫、解药挡不住；以后的特殊守卫只要多写能挡的死因', () => {
  const special = new GuardSkill('special', ['knife', 'poison', 'hunted', 'traded']);
  const s = new Table('bloodMoon').s;
  const run = (k: GuardSkill) => {
    const m = new Match(content, structuredClone(s));
    m.context.attack('hunted', 9, 4);
    m.context.shield(9, k.blocks, 1);
    m.night.resolve();
    return m.at(9).alive;
  };
  assert.deepEqual([run(special), run(new GuardSkill('plain', ['knife'])), run(new GuardSkill('all', ['knife', 'poison']))], [true, false, false]);
});
test('板子里没有专门的结算：板子只写数据', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(content.boards)), content.boards);
});

// ── 猎人看开枪状态：wolfKing 板子 3 猎人 ──
test('猎人每晚睁眼看开枪状态：在女巫之后；中毒就不能开，中刀不提示', () => {
  const start = () => new Table('wolfKing');
  const { steps } = start().s;
  assert.deepEqual(steps.slice(steps.indexOf('witch')), ['witch', 'hunter', 'seer']);
  assert.deepEqual(start().to('hunter').info(3), { canShoot: true });
  assert.equal(start().to('hunter').info(1), null);
  assert.deepEqual(start().knife(3).to('hunter').info(3), { canShoot: true }, '中刀和平时看到的一样');
  const poisoned = start().knife(3).to('witch').do({ type: 'poison', seat: 2, target: 3 }).to('hunter');
  assert.deepEqual(poisoned.info(3), { canShoot: false });
  poisoned.dawn().next().rejects({ type: 'shoot', seat: 3, target: 9 }, 'noSkill');
  // 毒别人不影响
  assert.deepEqual(start().to('witch').do({ type: 'poison', seat: 2, target: 9 }).to('hunter').info(3), { canShoot: true });
  // 出局后这一步照走，但没有信息
  assert.equal(start().toSpeech().exile(3).sleep().to('hunter').info(3), null);
});
test('猎人的状态和真正能不能开枪一致：换号码、被恐惧、毒被挡住', () => {
  const m = new Table('magician').do({ type: 'swap', seat: 4, targets: [3, 5] }).to('witch').do({ type: 'poison', seat: 2, target: 5 });
  assert.deepEqual(m.to('hunter').info(3), { canShoot: false }, '毒 5 号，实际落在猎人身上');
  assert.deepEqual(new Table('nightmare').do({ type: 'fear', seat: 12, target: 3 }).to('hunter').info(3), { sealed: true });
  const g = new Match(content, new Table('mirror').s).context;
  g.attack('poison', 3, 2);
  assert.equal(g.isSilenced(3), true);
  g.shield(3, ['knife', 'poison'], 12);
  assert.equal(g.isSilenced(3), false);
});

// ── 出局后不能开枪的原因 ──
test('狼王中毒：公布之前从任何方法都看不出来；公布后只告诉本人原因', () => {
  // 对照局：没有中毒，其余相同
  const play = (poison: boolean) => {
    const t = new Table('wolfKing').to('witch');
    return poison ? t.do({ type: 'poison', seat: 2, target: 12 }) : t;
  };
  const seen = (t: Table) => [engine.nightInfo(t.s, 12), engine.myActions(t.s, 12), engine.exitStatus(t.s, 12), engine.turnedTo(t.s, 12), engine.hand(t.s, 12).lost, t.s.log.filter((e) => e.public)];
  const [a, b] = [play(true), play(false)];
  assert.deepEqual(a.s.steps.filter((x) => 'wolves' !== x && x in content.roles.wolfKing.night), []);
  while (a.kind !== 'speech' && a.kind !== 'skills') {
    assert.deepEqual(seen(a), seen(b), a.kind);
    a.next();
    b.next();
  }
  assert.deepEqual([a.kind, engine.exitStatus(a.s, 12), engine.exitStatus(a.s, 2)], ['skills', { skills: [], blocked: ['poison'] }, null]);
  assert.ok(!JSON.stringify(a.s.log.filter((e) => e.public)).includes('poison'));
});
test('猎人出局后：能开枪就给技能；被恐惧、被毒说原因，两样都有就都说', () => {
  const status = (t: Table) => { t.dawn().next(); return engine.exitStatus(t.s, 3); };
  assert.deepEqual(status(new Table('nightmare').knife(3)), { skills: ['shoot'], blocked: [] });
  const feared = () => new Table('nightmare').do({ type: 'fear', seat: 12, target: 3 });
  assert.deepEqual(status(feared().to('witch').do({ type: 'poison', seat: 2, target: 3 })), { skills: [], blocked: ['sealed', 'poison'] });
  // 被恐惧时狼队照常能刀
  assert.deepEqual(status(feared().knife(3)), { skills: [], blocked: ['sealed'] });
  // 恐惧只管当晚：白天被放逐照样开枪
  assert.deepEqual(engine.exitStatus(feared().toSpeech().exile(3).s, 3), { skills: ['shoot'], blocked: [] });
});

test('梦魇在任何板子里都最先睁眼；恐惧到狼队友，狼队每个人得到同样的提示，看不出是谁', () => {
  assert.equal(content.nightOrder[0], 'nightmare');
  const roles = ['magician', 'lonelyGirl', 'merchant', 'dancer', 'guard', 'witch', 'seer', 'villager', 'wolf', 'wolf', 'nightmare', 'awakenedGargoyle'];
  assert.equal(engine.newGame({ board: { roles }, seed: 1 }).steps[0], 'nightmare');
  const t = fear(9).to('wolves');
  assert.deepEqual([9, 10, 11, 12].map((x) => t.info(x)!.sealed), [true, true, true, true]);
  assert.deepEqual([t.info(9), t.info(11)], [t.info(10), t.info(12)]);
  for (const seat of [9, 10, 11, 12]) t.rejects({ type: 'wolfVote', seat, target: 5 }, 'sealed');
});

// ── 带刀：小狼全部出局后，大狼改在狼人那一步睁眼 ──
test('带刀：大狼夜里自己睁眼时才告诉他，并给出小狼座位；别人看不到', () => {
  for (const [board, own] of [['mirror', 'hiddenWolf'], ['gargoyle', 'gargoyle'], ['dance', 'masker']] as const) {
    const t = new Table(board, { dead: [9, 10] });
    // 小狼还在：狼人那一步不叫他
    assert.equal(t.to('wolves').info(12), null, board);
    assert.equal(engine.armed(t.s, 12), null);
    const witch = t.s.players.find((p) => p.role === 'witch')!.seat;
    t.to('witch').do({ type: 'poison', seat: witch, target: 11 });
    // 最后一名小狼夜里出局：从竞选警长到下一夜他睁眼之前，都不提示
    while (t.step !== own) {
      assert.equal(engine.armed(t.s, 12), null, `${board} ${t.kind}`);
      t.next();
    }
    assert.deepEqual(engine.armed(t.s, 12), { team: [9, 10, 11] });
    assert.equal('knife' in t.info(12)!, false);
    assert.deepEqual([1, 5, 11].map((x) => engine.armed(t.s, x)), [null, null, null]);
    t.to('wolves');
    assert.deepEqual([t.info(12)!.knife, engine.armed(t.s, 12)], [true, { team: [9, 10, 11] }]);
    assert.deepEqual([1, 5, 11].map((x) => t.info(x)), [null, null, null]);
    t.do({ type: 'knife', seat: 12, target: 5 }).dawn();
    assert.deepEqual([t.alive(5), engine.armed(t.s, 12)], [false, null]);
  }
});
test('带刀：最后一名小狼白天被放逐，当晚就能刀；和狼队一起刀人的狼王没有这个提示', () => {
  const t = new Table('gargoyle', { dead: [9, 10] }).toSpeech().exile(11);
  assert.equal(engine.armed(t.s, 12), null);
  t.sleep().to('gargoyle');
  assert.deepEqual(engine.armed(t.s, 12), { team: [9, 10, 11] });
  t.to('wolves').do({ type: 'knife', seat: 12, target: 5 });
  assert.equal(engine.armed(new Table('wolfKing', { dead: [9, 10, 11] }).to('wolves').s, 12), null);
});
test('带刀：被转化的人没有自己的一步，公布死讯后就提示，好让他知道要睁眼', () => {
  const t = convert(1, [10]).to('witch').do({ type: 'poison', seat: 2, target: 11 }).toSpeech();
  assert.equal(engine.armed(t.s, 1), null);
  t.exile(12);
  assert.deepEqual(engine.armed(t.s, 1), { team: [10, 11, 12] });
});

// ── 奇迹商人第一夜必须送 ──
test('奇迹商人：第一夜不送就随机送一样；第二夜起不能送；离场也一样', () => {
  const seen = new Set<unknown>();
  for (let seed = 1; seed <= 30; seed++) {
    const t = new Table('merchant', { seed });
    if (seed % 2) t.s.players[3].absent = true;
    const e = t.next().last('gift')!;
    assert.ok(e.target !== 4 && ['check', 'poison', 'guard'].includes(e.choice as string));
    seen.add(e.choice);
  }
  assert.equal(seen.size, 3);
});
test('奇迹商人第一夜被恐惧：送不了，也不补送', () => {
  const roles: RoleName[] = ['seer', 'witch', 'guard', 'merchant', 'villager', 'villager', 'villager', 'wolf', 'wolf', 'nightmare'];
  const t = new Table('merchant');
  t.s = engine.newGame({ board: { roles }, seed: 1, roles });
  t.do({ type: 'fear', seat: 10, target: 4 }).to('merchant').rejects({ type: 'gift', seat: 4, target: 5, choice: 'check' }, 'sealed');
  assert.equal(t.next().last('gift'), undefined);
  nextNight(t).to('merchant').rejects({ type: 'gift', seat: 4, target: 5, choice: 'check' }, 'notThisNight');
  assert.deepEqual(t.info(4), { canGift: false });
});
