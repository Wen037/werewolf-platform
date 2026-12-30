// 自定义板子用的角色：纯白之女、狼巫、白狼王、觉醒白狼王、河豚、白猫、羊驼、子狐、乌鸦、咒狐、觉醒守卫
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engine, nightInfo, score, type RoleName } from './api.ts';
import { Play } from './play.ts';

const v = 'villager' as const;

test('纯白之女：首夜只查身份，第二夜起查到狼就出局，守护和解药都救不了；可以重复查', () => {
  const t = new Play(['pureLady', 'witch', 'guard', v, v, v, 'wolf', 'wolf']);
  t.to('pureLady').do({ type: 'check', seat: 1, target: 7 }).day();
  assert.equal(t.alive(7), true);
  assert.equal(t.s.log.find((e) => e.type === 'check')!.result, 'wolf');
  const guarded = new Play(t.s).night(2, 'guard').do({ type: 'guard', seat: 3, target: 7 }).to('pureLady').do({ type: 'check', seat: 1, target: 7 }).dawn();
  assert.deepEqual([guarded.alive(7), guarded.causes(7)], [false, ['exposed']]);
  t.night(2, 'wolves').knife(7).to('witch').do({ type: 'save', seat: 2, target: 7 }).to('pureLady').do({ type: 'check', seat: 1, target: 7 }).dawn();
  assert.deepEqual([t.alive(7), t.causes(7)], [false, ['exposed']]);
});
test('纯白之女查到咒狐：显示咒狐，不出局；查到模仿成好人的觉醒隐狼也不出局', () => {
  const t = new Play(['pureLady', 'curseFox', v, v, v, 'wolf', 'hiddenWolf', v]);
  t.to('hiddenWolf').do({ type: 'mimic', seat: 7, target: 3 }).night(2, 'pureLady').do({ type: 'check', seat: 1, target: 2 });
  assert.equal(t.s.log.findLast((e) => e.type === 'check')!.result, 'curseFox');
  t.day();
  assert.equal(t.alive(2), true);
  t.night(3, 'pureLady').do({ type: 'check', seat: 1, target: 7 }).day();
  assert.equal(t.alive(7), true);
});
test('觉醒隐狼模仿纯白之女：能查身份，查到狼就出局', () => {
  const t = new Play(['pureLady', v, v, v, v, 'wolf', 'hiddenWolf', v]);
  t.to('hiddenWolf').do({ type: 'mimic', seat: 7, target: 1 }).night(2, 'hiddenWolf').do({ type: 'check', seat: 7, target: 6 }).day();
  assert.equal(t.alive(6), false);
});

test('狼巫：在狼队之后查狼队以外的人，第二夜起查到纯白之女就出局', () => {
  const t = new Play(['pureLady', 'witch', v, v, v, v, 'wolf', 'wolfWitch']);
  assert.ok(t.s.steps.indexOf('wolves') < t.s.steps.indexOf('wolfWitch'));
  t.to('wolfWitch').rejects({ type: 'check', seat: 8, target: 7 }, 'notTeammate').do({ type: 'check', seat: 8, target: 1 }).day();
  assert.equal(t.alive(1), true);
  t.night(2, 'wolfWitch').do({ type: 'check', seat: 8, target: 1 }).day();
  assert.deepEqual([t.alive(1), t.causes(1)], [false, ['hexed']]);
});
test('纯白之女查出最后一狼，狼巫同夜查出她，她又是最后一神：狼胜', () => {
  const t = new Play(['pureLady', v, v, v, v, 'wolfWitch']);
  t.night(2, 'wolfWitch').do({ type: 'check', seat: 6, target: 1 }).to('pureLady').do({ type: 'check', seat: 1, target: 6 }).dawn();
  assert.equal(t.s.winner, 'wolf');
});

test('白狼王：自爆带走一人，翻牌，两人都结束后入夜；被带走的猎人还能开枪', () => {
  const t = new Play(['hunter', 'seer', v, v, v, v, 'wolf', 'whiteWolfKing']).day();
  t.rejects({ type: 'boomTake', seat: 8, target: 8 }, 'badTarget').do({ type: 'boomTake', seat: 8, target: 1 });
  assert.deepEqual([t.alive(8), t.alive(1), t.causes(1)], [false, false, ['taken']]);
  assert.deepEqual(t.seen('revealed').map((e) => e.role), ['whiteWolfKing']);
  t.do({ type: 'shoot', seat: 1, target: 7 });
  assert.equal(t.s.winner, 'good');
});
test('白狼王：普通自爆不翻牌、不带人；同时带走最后一神，狼胜', () => {
  const plain = new Play(['seer', 'witch', v, v, v, v, 'wolf', 'whiteWolfKing']).day().do({ type: 'selfDestruct', seat: 8 });
  assert.deepEqual([plain.seen('revealed').length, plain.seen('take').length], [0, 0]);
  const last = new Play(['seer', v, v, v, v, 'whiteWolfKing']).day().do({ type: 'boomTake', seat: 6, target: 1 });
  assert.equal(last.s.winner, 'wolf');
});
test('白狼王夜里被毒、死讯未公布：自爆带不走人', () => {
  const t = new Play(['witch', 'seer', v, v, v, v, 'wolf', 'whiteWolfKing'], true);
  t.to('witch').do({ type: 'poison', seat: 1, target: 8 }).dawn().do({ type: 'boomTake', seat: 8, target: 2 });
  assert.deepEqual([t.alive(8), t.alive(2)], [false, true]);
  assert.equal(t.seen('selfDestruct').length, 1);
  assert.equal(t.seen('take').length + t.seen('revealed').length, 0);
});
test('警上只剩白狼王和另一人，带走对方：警徽流失，直接入夜', () => {
  const t = new Play(['seer', 'witch', v, v, v, v, v, v, v, 'wolf', 'wolf', 'whiteWolfKing'], true).dawn();
  t.do({ type: 'signup', seat: 1, join: true }, { type: 'signup', seat: 12, join: true }).next();
  assert.equal(t.s.phase.kind, 'campaign');
  t.do({ type: 'boomTake', seat: 12, target: 1 });
  assert.equal(t.s.badgeLost, true);
  assert.equal(t.seen('nightDeaths').length, 1);
  t.to('wolves');
  assert.equal(t.s.round, 2);
});

test('觉醒白狼王：引爆好人，对方不翻牌，能带走一人；猎人不能再开枪；一局一次', () => {
  const t = new Play(['hunter', 'seer', v, v, v, v, 'wolf', 'awakenedWhiteWolfKing']).day();
  t.rejects({ type: 'selfDestruct', seat: 8 }, 'induceFirst').do({ type: 'induce', seat: 8, target: 1 });
  assert.equal(engine.exitAsked(t.s), true);
  assert.deepEqual(engine.exitStatus(t.s, 1), { skills: ['inducedTake'], blocked: [] });
  t.rejects({ type: 'shoot', seat: 1, target: 7 }, 'noSkill').do({ type: 'take', seat: 1, target: 7 });
  assert.deepEqual([t.alive(1), t.alive(7)], [false, false]);
  assert.deepEqual([t.seen('revealed').length, t.s.players[0].known], [0, false]);
  // 谁引爆的，不公开
  assert.ok(t.seen('induced').every((e) => !('by' in e)));
  t.night(2, 'wolves').day().rejects({ type: 'induce', seat: 8, target: 2 }, 'alreadyDone').do({ type: 'selfDestruct', seat: 8 });
  assert.equal(t.alive(8), false);
});
test('觉醒白狼王：可以引爆自己，不翻牌；警上可以普通自爆', () => {
  const t = new Play(['hunter', 'seer', v, v, v, v, 'wolf', 'awakenedWhiteWolfKing']).day().do({ type: 'induce', seat: 8, target: 8 });
  assert.equal(t.seen('revealed').length, 0);
  t.do({ type: 'take', seat: 8, target: 2 });
  assert.equal(t.alive(2), false);
  const early = new Play(['hunter', 'seer', v, v, v, v, 'wolf', 'awakenedWhiteWolfKing'], true).dawn();
  early.rejects({ type: 'induce', seat: 8, target: 1 }, 'notNow').do({ type: 'selfDestruct', seat: 8 });
  assert.equal(early.alive(8), false);
});

test('觉醒守卫：守住的人整个昼夜都不会出局，和解药一起也没事；不能连续两天守同一人，夜里用了白天就不能再用', () => {
  const t = new Play(['awakenedGuard', 'witch', 'hunter', v, v, v, 'wolf', 'wolf']);
  t.to('awakenedGuard').do({ type: 'guard', seat: 1, target: 4 }).knife(4).to('witch').do({ type: 'save', seat: 2, target: 4 }).day();
  assert.equal(t.alive(4), true);
  t.rejects({ type: 'wardByDay', seat: 1, target: 5 }, 'alreadyDone').vote(4);
  assert.equal(t.alive(4), true);
  assert.equal(t.seen('noExile').length, 1);
  assert.equal(t.s.round, 2);
  t.to('awakenedGuard').rejects({ type: 'guard', seat: 1, target: 4 }, 'sameTargetTwice').day();
  t.rejects({ type: 'wardByDay', seat: 1, target: 4 }, 'sameTargetTwice').do({ type: 'wardByDay', seat: 1, target: 5 });
  assert.equal(t.s.phase.kind, 'speech');
  assert.ok(!t.s.log.findLast((e) => e.type === 'wardByDay')!.public);
  t.vote(5);
  assert.equal(t.alive(5), true);
});
test('觉醒守卫：守着的狼自爆不成，被引爆的人也不出局，白天继续', () => {
  const roles: RoleName[] = ['awakenedGuard', 'seer', 'witch', v, v, v, 'wolf', 'awakenedWhiteWolfKing'];
  const t = new Play(roles).day().do({ type: 'wardByDay', seat: 1, target: 7 }, { type: 'selfDestruct', seat: 7 });
  assert.deepEqual([t.alive(7), t.s.phase.kind, t.seen('boomFailed').length], [true, 'speech', 1]);
  t.rejects({ type: 'selfDestruct', seat: 7 }, 'alreadyDone');
  const u = new Play(roles).day().do({ type: 'wardByDay', seat: 1, target: 2 }, { type: 'induce', seat: 8, target: 2 });
  assert.deepEqual([u.alive(2), u.s.phase.kind, u.seen('induceFailed').map((e) => e.seat), u.seen('revealed').length], [true, 'speech', [2], 0]);
});
test('觉醒守卫守着白痴：被放逐不翻牌；守着替罪羊，平票时他也不出局', () => {
  const t = new Play(['awakenedGuard', 'idiot', v, v, v, 'wolf']).day().do({ type: 'wardByDay', seat: 1, target: 2 }).vote(2);
  assert.equal(t.seen('idiotRevealed').length, 0);
  const g = new Play(['awakenedGuard', 'scapegoat', v, v, v, 'wolf']).day().do({ type: 'wardByDay', seat: 1, target: 2 });
  g.to('exileVote').do({ type: 'vote', seat: 1, target: 3 }, { type: 'vote', seat: 3, target: 1 }).next().to('exileVote').do({ type: 'vote', seat: 4, target: 1 }, { type: 'vote', seat: 5, target: 3 }).next();
  assert.deepEqual([g.alive(2), g.seen('noExile').length], [true, 1]);
});
test('觉醒守卫什么都挡得住：毒药、殉情、纯白之女、觉醒爪击；决斗到守着的狼，发言继续', () => {
  const t = new Play(['awakenedGuard', 'witch', 'pureLady', v, v, v, 'wolfBeauty', 'wolf']);
  t.night(2, 'awakenedGuard').do({ type: 'guard', seat: 1, target: 8 }).to('witch').do({ type: 'poison', seat: 2, target: 8 }).to('pureLady').do({ type: 'check', seat: 3, target: 8 }).day();
  assert.equal(t.alive(8), true);
  const love = new Play(['awakenedGuard', 'witch', 'hunter', v, v, v, 'wolfBeauty', 'wolf']);
  love.to('wolfBeauty').do({ type: 'charm', seat: 7, target: 4 }).day().do({ type: 'wardByDay', seat: 1, target: 4 }).vote(7);
  assert.deepEqual([love.alive(7), love.alive(4)], [false, true]);
  const duel = new Play(['awakenedGuard', 'knight', 'seer', v, v, v, 'wolf', 'wolf']).day();
  duel.do({ type: 'wardByDay', seat: 1, target: 7 }, { type: 'duel', seat: 2, target: 7 });
  assert.deepEqual([duel.alive(2), duel.alive(7), duel.s.phase.kind], [true, true, 'speech']);
});
test('觉醒守卫守着要离开的血月使徒：多留一天，不守了才出局', () => {
  const moon = new Play(['awakenedGuard', 'seer', v, v, v, v, 'bloodMoon']).day().vote(7);
  moon.to('awakenedGuard').do({ type: 'guard', seat: 1, target: 7 }).day();
  assert.equal(moon.alive(7), true);
  moon.to('wolves').dawn();
  assert.equal(moon.alive(7), false);
});

test('乌鸦：第二天放逐投票多一票，自己夜里出局也算；不能连续两晚选同一人，可以选自己', () => {
  const t = new Play(['crow', 'seer', 'witch', v, v, v, 'wolf', 'wolf']);
  t.knife(1).to('crow').do({ type: 'curse', seat: 1, target: 4 }).day().to('exileVote');
  t.do({ type: 'vote', seat: 2, target: 5 }, { type: 'vote', seat: 3, target: 4 }).next();
  assert.deepEqual(t.seen('exileVote')[0].rows, [{ target: 4, voters: [3], score: 2, extra: 1 }, { target: 5, voters: [2], score: 1 }]);
  assert.equal(t.alive(4), false);
  const u = new Play(['crow', 'seer', 'witch', v, v, v, 'wolf', 'wolf']).to('crow').do({ type: 'curse', seat: 1, target: 1 });
  // 没有人投票时，多出来的一票也算，所以先投别人
  u.day().vote(4).night(2, 'crow').rejects({ type: 'curse', seat: 1, target: 1 }, 'sameTargetTwice').do({ type: 'curse', seat: 1, target: 2 });
});

test('子狐：第二夜起迷惑一次，对方是狼，狼队当晚不能刀；是狼美人，也不能魅惑', () => {
  const roles: RoleName[] = ['foxKit', 'seer', 'witch', v, v, v, 'wolf', 'wolfBeauty'];
  const t = new Play(roles).to('foxKit').rejects({ type: 'bewitch', seat: 1, target: 7 }, 'notThisNight');
  t.night(2, 'foxKit').do({ type: 'bewitch', seat: 1, target: 8 }).to('wolves').rejects({ type: 'wolfVote', seat: 7, target: 4 }, 'sealed');
  assert.equal(nightInfo(t.s, 7)!.sealed, true);
  t.to('wolfBeauty').rejects({ type: 'charm', seat: 8, target: 4 }, 'sealed');
  assert.equal(nightInfo(t.s, 8)!.sealed, true);
  t.night(3, 'foxKit').rejects({ type: 'bewitch', seat: 1, target: 7 }, 'alreadyDone').knife(4).day();
  assert.equal(t.alive(4), false);
  const good = new Play(roles).night(2, 'foxKit').do({ type: 'bewitch', seat: 1, target: 4 }).knife(5).day();
  assert.equal(good.alive(5), false);
  // 单独带刀的狼也一样
  const lone = new Play(['foxKit', 'seer', v, v, v, 'wolf', 'gargoyle', v]).day().vote(6).night(2, 'foxKit').do({ type: 'bewitch', seat: 1, target: 7 });
  lone.to('wolves').rejects({ type: 'knife', seat: 7, target: 3 }, 'sealed');
  // 额外狼刀也一样
  const extra = new Play(['foxKit', 'seer', v, v, v, 'wolf', 'hiddenWolf', v]).to('hiddenWolf').do({ type: 'mimic', seat: 7, target: 6 }).day().vote(6);
  extra.night(2, 'foxKit').do({ type: 'bewitch', seat: 1, target: 7 }).to('hiddenWolf').rejects({ type: 'extraKnife', seat: 7, target: 3 }, 'sealed');
});

test('河豚：放逐之后翻牌，带走投自己的人，平票两轮都算；没有人投就不能用', () => {
  const roles: RoleName[] = ['pufferfish', 'seer', 'witch', v, v, v, 'wolf', 'wolf'];
  const t = new Play(roles).day().to('exileVote');
  t.do({ type: 'vote', seat: 7, target: 1 }, { type: 'vote', seat: 1, target: 7 }).next().to('exileVote').do({ type: 'vote', seat: 4, target: 1 }, { type: 'vote', seat: 5, target: 7 }, { type: 'vote', seat: 6, target: 7 }).next();
  assert.equal(t.alive(7), false);
  t.rejects({ type: 'sting', seat: 1 }, 'noSkill').to('dusk').do({ type: 'sting', seat: 1 });
  assert.deepEqual([t.alive(1), t.alive(4), t.causes(4)], [true, false, ['stung']]);
  t.night(2, 'wolves').day().vote(1).to('dusk').rejects({ type: 'sting', seat: 1 }, 'alreadyDone');
  new Play(roles).day().to('exileVote').next().to('dusk').rejects({ type: 'sting', seat: 1 }, 'nobodyVoted');
  const own = new Play(roles).day().vote(1).to('dusk').do({ type: 'sting', seat: 1 });
  assert.equal(own.s.winner, 'wolf');
});
test('河豚夜里被刀：公布时翻牌，狼美人当天带不走人；同时被毒就不翻牌', () => {
  const roles: RoleName[] = ['pufferfish', 'seer', 'witch', v, v, v, v, 'wolf', 'wolfBeauty'];
  const t = new Play(roles).knife(1).to('wolfBeauty').do({ type: 'charm', seat: 9, target: 4 }).day();
  assert.equal(t.seen('venom').length, 1);
  t.vote(9);
  assert.deepEqual([t.alive(9), t.alive(4)], [false, true]);
  const poisoned = new Play(roles).knife(1).to('wolfBeauty').do({ type: 'charm', seat: 9, target: 4 }).to('witch').do({ type: 'poison', seat: 3, target: 1 }).day().vote(9);
  assert.deepEqual([poisoned.seen('venom').length, poisoned.alive(4)], [0, false]);
});

test('白猫：夜里被刀，公布时翻牌，发完言就出局，不投票', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'wolf']).knife(1).dawn();
  assert.deepEqual([t.seen('nightDeaths')[0].seats, t.seen('catRevealed').length, t.alive(1)], [[], 1, true]);
  t.to('exileVote');
  assert.deepEqual([t.alive(1), t.causes(1), t.seen('catLeaves').length], [false, ['departed'], 1]);
  assert.ok(t.s.phase.kind === 'exileVote' && !t.s.phase.voters.includes(1));
});
test('白猫被放逐：翻牌留下，当晚刀不死，到第二天放逐投票后出局', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'wolf']).day().vote(1);
  assert.deepEqual([t.alive(1), t.seen('exiled').length, t.seen('catRevealed').length], [true, 0, 1]);
  t.to('wolves').rejects({ type: 'wolfVote', seat: 7, target: 1 }, 'badTarget').to('witch').rejects({ type: 'poison', seat: 3, target: 1 }, 'badTarget').to('seer').rejects({ type: 'check', seat: 2, target: 1 }, 'badTarget').day();
  assert.equal(t.alive(1), true);
  t.to('exileVote').rejects({ type: 'vote', seat: 2, target: 1 }, 'badTarget').night(3, 'wolves');
  assert.equal(t.alive(1), false);
});
test('翻了牌的白猫，白天的技能也选不中他：开枪、决斗、带走、引爆', () => {
  const t = new Play(['whiteCat', 'hunter', 'knight', v, v, v, 'awakenedWhiteWolfKing', 'whiteWolfKing', 'wolf']).knife(1).day();
  t.rejects({ type: 'duel', seat: 3, target: 1 }, 'badTarget').rejects({ type: 'induce', seat: 7, target: 1 }, 'badTarget').rejects({ type: 'boomTake', seat: 8, target: 1 }, 'badTarget');
  const next = new Play(['whiteCat', 'hunter', 'knight', v, v, v, 'wolf', 'wolf', 'wolf']).day().vote(1).day().vote(2).rejects({ type: 'shoot', seat: 2, target: 1 }, 'badTarget');
  assert.equal(next.alive(1), true);
});
test('白猫翻牌后狼自爆：随即出局；最后一神是白猫：夜里翻牌，发完言狼人就赢；白天翻牌，下次放逐最后一狼，好人先赢', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'wolf']).knife(1).day().do({ type: 'selfDestruct', seat: 7 }).to('wolves');
  assert.equal(t.alive(1), false);
  const last = new Play(['whiteCat', v, v, v, v, 'wolf']).day().vote(1).day().vote(6);
  assert.equal(last.s.winner, 'good');
  const lost = new Play(['whiteCat', v, v, v, v, 'wolf']).knife(1).day().next();
  assert.equal(lost.s.winner, 'wolf');
});
test('觉醒隐狼模仿白猫：出局时也多活；不能模仿翻了牌的白猫', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'hiddenWolf']).to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 1 }).day().vote(8);
  assert.equal(t.alive(8), true);
  const u = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'hiddenWolf']).day().vote(1).to('hiddenWolf').rejects({ type: 'mimic', seat: 8, target: 1 }, 'badTarget');
  assert.equal(u.alive(1), true);
});

test('觉醒隐狼模仿谁就有谁的技能：引爆、自爆带人、咒狐不怕刀、混血儿没有', () => {
  const as = (target: number) => new Play(['curseFox', 'lonelyGirl', 'hunter', v, v, v, 'wolf', 'hiddenWolf', 'whiteWolfKing', 'awakenedWhiteWolfKing', v, v, v, 'seer']).to('hiddenWolf').do({ type: 'mimic', seat: 8, target });
  const blast = as(10).day().do({ type: 'induce', seat: 8, target: 3 }).do({ type: 'take', seat: 3, target: 4 });
  assert.deepEqual([blast.alive(8), blast.alive(3), blast.alive(4)], [true, false, false]);
  const boom = as(9).day().do({ type: 'boomTake', seat: 8, target: 3 }).do({ type: 'shoot', seat: 3, target: 4 });
  assert.deepEqual([boom.alive(8), boom.alive(3), boom.alive(4)], [false, false, false]);
  assert.equal(as(1).knife(8).day().alive(8), true);
  assert.equal(as(2).knife(8).day().alive(8), false);
});
test('被引爆的猎人不能开枪；被他带走的猎人可以', () => {
  const t = new Play(['hunter', 'seer', v, v, v, v, 'wolf', 'awakenedWhiteWolfKing', 'witch']).day().do({ type: 'induce', seat: 8, target: 2 }).do({ type: 'take', seat: 2, target: 1 });
  t.do({ type: 'shoot', seat: 1, target: 7 });
  assert.equal(t.alive(7), false);
});
test('觉醒守卫白天替好人挡下放逐加分，替狼挡下不加不扣', () => {
  const points = (target: number) => {
    const t = new Play(['awakenedGuard', 'seer', v, v, v, v, 'wolf', 'wolf', v]).day().do({ type: 'wardByDay', seat: 1, target }).vote(target).vote(7).vote(8);
    while (t.s.phase.kind !== 'ended') t.next();
    return score(t.s)[0].items.filter((x) => x.key.startsWith('skill')).map((x) => [x.key, x.points]);
  };
  assert.deepEqual([points(3), points(7)], [[['skillGood', 0.5]], []]);
});

test('羊驼算平民：平民都出局但羊驼还在，狼人没有赢', () => {
  const t = new Play(['seer', 'witch', 'alpaca', v, 'wolf', v]).knife(4).day().vote(6).to('wolves');
  assert.equal(t.s.winner, null);
  t.knife(3).dawn();
  assert.equal(t.s.winner, 'wolf');
});

test('咒狐：刀不死，被查出局；狼先屠边而咒狐还在，咒狐赢', () => {
  const roles: RoleName[] = ['seer', 'witch', 'curseFox', v, v, 'wolf', 'wolf'];
  const seen = new Play(roles).knife(3).to('seer').do({ type: 'check', seat: 1, target: 3 });
  assert.equal(seen.s.log.findLast((e) => e.type === 'check')!.result, 'good');
  seen.dawn();
  assert.deepEqual([seen.alive(3), seen.causes(3)], [false, ['divined']]);
  const t = new Play(roles).knife(4).night(2, 'wolves').knife(5).to('witch').do({ type: 'poison', seat: 2, target: 3 }).dawn();
  assert.deepEqual([t.s.winner, t.s.winners], ['fox', [3]]);
  assert.equal(score(t.s).length, 7);
});
test('咒狐：首次梦游能保住被查；幸运儿的查验会让他出局；模仿者会被查出局，但不跟着赢', () => {
  const dream = new Play(['seer', 'dreamer', 'curseFox', v, v, v, 'wolf', 'wolf']).to('dreamer').do({ type: 'dream', seat: 2, target: 3 }).to('seer').do({ type: 'check', seat: 1, target: 3 }).day();
  assert.equal(dream.alive(3), true);
  const lucky = new Play(['merchant', 'witch', 'curseFox', v, v, v, 'wolf', 'wolf']).to('merchant').do({ type: 'gift', seat: 1, target: 4, choice: 'check' }).to('lucky').do({ type: 'check', seat: 4, target: 3 }).day();
  assert.equal(lucky.alive(3), false);
  const mimic = new Play(['seer', 'witch', 'curseFox', v, v, v, 'wolf', 'hiddenWolf']).to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 3 }).to('seer').do({ type: 'check', seat: 1, target: 8 });
  assert.equal(mimic.s.log.findLast((e) => e.type === 'check')!.result, 'good');
  assert.equal(mimic.dawn().alive(8), false);
});
test('白猫被狼美人带走：没翻牌的翻牌留下，翻过牌的没事', () => {
  const roles: RoleName[] = ['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'wolfBeauty'];
  const t = new Play(roles).to('wolfBeauty').do({ type: 'charm', seat: 8, target: 1 }).day().vote(8);
  assert.deepEqual([t.alive(8), t.alive(1), t.seen('catRevealed').length], [false, true, 1]);
  t.night(3, 'wolves');
  assert.equal(t.alive(1), false);
  // 当晚中刀翻了牌，第二天狼美人出局也带不走
  const shown = new Play(roles).knife(1).to('wolfBeauty').do({ type: 'charm', seat: 8, target: 1 }).day().vote(8);
  assert.deepEqual([shown.alive(8), shown.seen('catRevealed').length, shown.causes(1).includes('lovesick')], [false, 1, false]);
});
test('觉醒隐狼模仿旧角色，也有对方的技能', () => {
  const as = (role: RoleName, more: RoleName = 'witch') => new Play([role, more, v, v, v, v, 'wolf', 'hiddenWolf', v, v]).to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 1 });
  const night = (role: RoleName, more?: RoleName) => as(role, more).night(2, 'hiddenWolf');
  const seer = night('seer').do({ type: 'check', seat: 8, target: 7 });
  assert.equal(seer.s.log.findLast((e) => e.type === 'check')!.result, 'wolf');
  const lamp = night('lampSeer').do({ type: 'check', seat: 8, target: 7 });
  assert.equal(lamp.s.log.findLast((e) => e.type === 'check')!.result, 'good');
  assert.equal(night('gargoyle').do({ type: 'check', seat: 8, target: 2 }).s.log.findLast((e) => e.type === 'check')!.result, 'witch');
  // 首夜刚模仿，当晚还没有守墓的消息
  assert.equal('exiled' in nightInfo(as('gravekeeper').s, 8)!, false);
  const grave = as('gravekeeper').day().vote(7).night(2, 'hiddenWolf');
  assert.deepEqual([nightInfo(grave.s, 8)!.exiled, nightInfo(grave.s, 8)!.side], [7, 'wolf']);
  assert.equal(night('witcher').do({ type: 'hunt', seat: 8, target: 3 }).dawn().alive(8), false);
  assert.equal(night('nightmare').do({ type: 'fear', seat: 8, target: 7 }).s.players[6].sealed.includes(2), true);
  // 换号码以后，刀落在对方身上
  const swap = night('magician').do({ type: 'swap', seat: 8, targets: [3, 4] }).knife(3).dawn();
  assert.deepEqual([swap.alive(3), swap.alive(4)], [true, false]);
  const charm = night('wolfBeauty').do({ type: 'charm', seat: 8, target: 3 }).day().vote(8);
  assert.deepEqual([charm.alive(8), charm.alive(3)], [false, false]);
  const cloak = night('phantomKing').do({ type: 'cloak', seat: 8 }).day().vote(8);
  assert.deepEqual([cloak.alive(8), cloak.seen('revealed')[0].role], [true, 'phantomKing']);
  assert.equal(as('witcher').to('witch').do({ type: 'poison', seat: 2, target: 8 }).dawn().alive(8), true);
  // 两个舞者各跳各的
  const dance = night('dancer').do({ type: 'dance', seat: 8, targets: [3, 4, 7] }).to('dancer');
  assert.deepEqual(dance.dawn().alive(7), false);
});
test('觉醒隐狼模仿旧角色，白天的技能也有', () => {
  const as = (role: RoleName, more: RoleName = 'witch') => new Play([role, more, v, v, v, v, 'wolf', 'hiddenWolf', v, v]).to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 1 }).day();
  const duel = as('knight').do({ type: 'duel', seat: 8, target: 7 });
  assert.deepEqual([duel.alive(7), duel.alive(8)], [false, true]);
  const idiot = as('idiot').vote(8);
  assert.deepEqual([idiot.alive(8), idiot.seen('idiotRevealed').length], [true, 1]);
  const named = as('detective').do({ type: 'investigate', seat: 8 }).to('verdict').do({ type: 'accuse', seat: 8, target: 3 });
  assert.deepEqual([named.alive(3), named.seen('revealed')[0].role], [false, 'detective']);
  const moon = as('bloodMoon').do({ type: 'selfDestruct', seat: 8 }).night(2, 'witch');
  assert.equal(nightInfo(moon.s, 2)!.sealed, true);
  const shot = as('wolfKing').vote(8).do({ type: 'shoot', seat: 8, target: 3 });
  assert.equal(shot.alive(3), false);
  const tie = as('scapegoat').vote(1);
  const goat = tie.night(2, 'wolves').day().to('exileVote');
  goat.do({ type: 'vote', seat: 3, target: 4 }, { type: 'vote', seat: 4, target: 3 }).next().to('exileVote');
  goat.do({ type: 'vote', seat: 5, target: 3 }, { type: 'vote', seat: 6, target: 4 }).next();
  assert.equal(goat.alive(8), false);
});
test('觉醒隐狼模仿河豚：放逐投票后也能带走投自己的人', () => {
  const t = new Play(['pufferfish', 'seer', 'witch', v, v, v, 'wolf', 'hiddenWolf']);
  t.to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 1 }).night(2, 'wolves').day().vote(8, 4);
  t.to('dusk').do({ type: 'sting', seat: 8 });
  assert.equal(t.alive(4), false);
});

const roars = (t: Play) => t.seen('roar').map((e) => e.yes);
test('熊：左右最近的存活玩家里有狼就咆哮，先公布再上警', () => {
  assert.deepEqual(roars(new Play(['bear', v, v, v, 'seer', 'wolf']).dawn()), [true]); // 6 号在 1 号旁边
  assert.deepEqual(roars(new Play(['bear', v, v, v, 'wolf', 'seer']).dawn()), [false]);
  const signup = new Play(['bear', v, v, v, 'seer', 'wolf'], true).dawn();
  assert.deepEqual([signup.step, roars(signup)], ['signup', [true]]);
  assert.equal(signup.seen('nightDeaths').length, 0);
});
test('熊：按结算前的邻座算，出局的人跳过', () => {
  const roles: RoleName[] = ['bear', v, 'wolf', v, v, 'seer', 'wolf', v];
  // 熊当夜出局，旁边原来没有狼
  const t = new Play(roles).knife(2).day();
  assert.deepEqual([roars(t), t.alive(2)], [[false], false]);
  t.night(2, 'wolves').day();
  assert.deepEqual(roars(t), [false, true]); // 2 号不在了，旁边是 3 号
  // 熊旁边有狼，当夜出局：先公布咆哮，再公布出局；以后每天都公布没有咆哮
  const near = new Play(['wolf', 'bear', v, v, v, 'seer', 'wolf', v, v]).knife(2).day();
  assert.deepEqual(near.s.log.filter((e) => e.public).map((e) => e.type).slice(0, 2), ['roar', 'nightDeaths']);
  assert.deepEqual([roars(near), near.alive(2)], [[true], false]);
  near.night(2, 'wolves').day();
  assert.deepEqual(roars(near), [true, false]);
});
test('熊：转化的人算狼；觉醒隐狼模仿过别人，就看模仿的身份', () => {
  const by = (roles: RoleName[], ...first: Parameters<Play['do']>) => {
    const t = new Play(roles);
    for (const a of first) t.to(a.type === 'mimic' ? 'hiddenWolf' : 'awakened').do(a);
    return roars(t.day())[0];
  };
  const beside: RoleName[] = ['bear', 'hiddenWolf', 'seer', v, 'awakenedGargoyle', v, 'wolf', v];
  assert.equal(by(beside), true); // 没模仿过
  assert.equal(by(beside, { type: 'mimic', seat: 2, target: 3 }), false);
  assert.equal(by(beside, { type: 'mimic', seat: 2, target: 5 }), true);
  assert.equal(by(beside, { type: 'mimic', seat: 2, target: 7 }), true);
  const turned: RoleName[] = ['bear', v, 'seer', 'awakenedGargoyle', v, v];
  assert.equal(by(turned), false);
  assert.equal(by(turned, { type: 'convert', seat: 4, target: 5 }), false);
  assert.equal(by(['bear', v, 'awakenedGargoyle', v, v, 'seer'], { type: 'convert', seat: 3, target: 2 }), true);
  assert.equal(by(['bear', 'curseFox', 'wolf', v, v, 'seer']), false);
});
test('熊自己被转化：旁边没有别的狼就不咆哮', () => {
  const t = new Play([v, 'bear', 'awakenedGargoyle', v, 'seer', v, 'wolf', v]);
  t.to('awakened').do({ type: 'convert', seat: 3, target: 2 }).day();
  assert.deepEqual(roars(t), [true]); // 旁边是觉醒石像鬼
  t.vote(3).night(2, 'wolves').day();
  assert.deepEqual(roars(t), [true, false]);
});
test('熊：觉醒隐狼模仿熊，就有两只熊', () => {
  const roles: RoleName[] = ['bear', v, v, 'seer', 'wolf', 'hiddenWolf', v, 'witch', v];
  assert.deepEqual(roars(new Play(roles).day()), [false]);
  const t = new Play(roles).to('hiddenWolf').do({ type: 'mimic', seat: 6, target: 1 }).day();
  assert.deepEqual(roars(t), [true]);
  // 真的熊出局了，模仿的那只还在
  t.vote(1).night(2, 'wolves').day();
  assert.deepEqual(roars(t), [true, true]);
});
test('熊：昨夜压着不公布时，天亮照样公布', () => {
  const t = new Play(['bear', 'wolf', v, 'alchemist', 'seer', v, v, 'wolf']).knife(1).day();
  assert.deepEqual([roars(t), t.s.withheld, t.seen('nightDeaths').length], [[true], true, 0]);
  assert.deepEqual(roars(new Play(['seer', 'wolf', v, v]).day()), []); // 板子上没有熊，什么都不说
});
test('熊：被恐惧，或者血月使徒自爆后的那一夜，照样公布', () => {
  const t = new Play(['bear', 'bloodMoon', v, 'seer', v, v, 'nightmare', v, v]);
  t.to('nightmare').do({ type: 'fear', seat: 7, target: 1 }).day();
  assert.deepEqual(roars(t), [true]);
  t.do({ type: 'selfDestruct', seat: 2 }).night(2, 'wolves').day();
  assert.deepEqual(roars(t), [true, false]); // 旁边换成 3 号和 9 号
  const near = new Play(['bear', 'bloodMoon', 'wolf', 'seer', v, v, v, v]).day().do({ type: 'selfDestruct', seat: 2 }).night(2, 'wolves').day();
  assert.deepEqual(roars(near), [true, true]);
});
