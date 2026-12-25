// 自定义板子用的角色：纯白之女、狼巫、白狼王、觉醒白狼王、河豚、白猫、羊驼、子狐、乌鸦、咒狐、觉醒守卫
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, engine, newGame, nightInfo, RuleError, score, type Action, type GameState, type RoleName } from './api.ts';

/** 自己配的一桌：座位按写的顺序 */
class Play {
  s: GameState;
  constructor(roles: RoleName[] | GameState, sheriff = false) {
    this.s = !Array.isArray(roles) ? roles : newGame({ board: { roles, rules: { sheriff } }, seed: 1, roles });
  }
  do(...actions: Action[]) { for (const a of actions) this.s = apply(this.s, a); return this; }
  next() { return this.do({ type: 'next' }); }
  rejects(a: Action, code: string) {
    assert.throws(() => apply(this.s, a), (e: unknown) => e instanceof RuleError && e.code === code);
    return this;
  }
  get step() { return this.s.phase.kind === 'night' ? this.s.steps[this.s.phase.step] : this.s.phase.kind; }
  /** 走到这一步或这个阶段，什么都不做 */
  to(step: string) {
    for (let i = 0; this.step !== step; i++) {
      assert.ok(i < 60 && this.s.phase.kind !== 'ended', `走不到 ${step}，停在 ${this.step}`);
      this.next();
    }
    return this;
  }
  /** 走到第 n 夜的这一步 */
  night(n: number, step: string) {
    while (this.s.round < n || this.s.phase.kind !== 'night') this.next();
    return this.to(step);
  }
  knife(target: number) {
    this.to('wolves');
    for (const p of this.s.players) if (p.alive && nightInfo(this.s, p.seat)) this.do({ type: 'wolfVote', seat: p.seat, target });
    return this;
  }
  dawn() { while (this.s.phase.kind === 'night') this.next(); return this; }
  day() { return this.dawn().to('speech'); }
  /** 投票：其余的人弃票 */
  vote(target: number, ...voters: number[]) {
    this.to('exileVote');
    const all = this.s.phase.kind === 'exileVote' ? this.s.phase.voters : [];
    for (const seat of all) this.do({ type: 'vote', seat, target: !voters.length || voters.includes(seat) ? target : null });
    return this;
  }
  alive(seat: number) { return this.s.players[seat - 1].alive; }
  causes(seat: number) { return this.s.players[seat - 1].causes; }
  seen(type: string) { return this.s.log.filter((e) => e.public && e.type === type); }
}
const v = 'villager' as const;

test('纯白之女：首夜只查身份，第二夜起查到狼就出局，守护和解药都救不了；可以重复查', () => {
  const t = new Play(['pureLady', 'witch', 'guard', v, v, v, 'wolf', 'wolf']);
  t.to('pureLady').do({ type: 'check', seat: 1, target: 7 }).day();
  assert.equal(t.alive(7), true);
  assert.equal(t.s.log.find((e) => e.type === 'check')!.result, 'wolf');
  t.night(2, 'pureLady').do({ type: 'check', seat: 1, target: 7 });
  const guarded = new Play(t.s).to('guard').do({ type: 'guard', seat: 3, target: 7 }).dawn();
  assert.deepEqual([guarded.alive(7), guarded.causes(7)], [false, ['exposed']]);
  t.knife(7).to('witch').do({ type: 'save', seat: 2, target: 7 }).dawn();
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
test('觉醒隐狼模仿纯白之女：能查身份，查到狼也不出局', () => {
  const t = new Play(['pureLady', v, v, v, v, 'wolf', 'hiddenWolf', v]);
  t.to('hiddenWolf').do({ type: 'mimic', seat: 7, target: 1 }).night(2, 'hiddenWolf').do({ type: 'check', seat: 7, target: 6 }).day();
  assert.equal(t.alive(6), true);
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
  t.night(2, 'pureLady').do({ type: 'check', seat: 1, target: 6 }).to('wolfWitch').do({ type: 'check', seat: 6, target: 1 }).dawn();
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

test('觉醒白狼王：诱导好人自爆，对方翻牌并能带走一人；猎人不能再开枪；一局一次', () => {
  const t = new Play(['hunter', 'seer', v, v, v, v, 'wolf', 'awakenedWhiteWolfKing']).day();
  t.rejects({ type: 'selfDestruct', seat: 8 }, 'induceFirst').do({ type: 'induce', seat: 8, target: 1 });
  assert.equal(engine.exitAsked(t.s), true);
  assert.deepEqual(engine.exitStatus(t.s, 1), { skills: ['inducedTake'], blocked: [] });
  t.rejects({ type: 'shoot', seat: 1, target: 7 }, 'noSkill').do({ type: 'take', seat: 1, target: 7 });
  assert.deepEqual([t.alive(1), t.alive(7)], [false, false]);
  assert.deepEqual(t.seen('revealed').map((e) => [e.seat, e.role]), [[1, 'hunter']]);
  // 谁诱导的，不公开
  assert.ok(t.seen('induced').every((e) => !('by' in e)));
  t.night(2, 'wolves').day().rejects({ type: 'induce', seat: 8, target: 2 }, 'alreadyDone').do({ type: 'selfDestruct', seat: 8 });
  assert.equal(t.alive(8), false);
});
test('觉醒白狼王：可以诱导自己，狼不翻牌；警上可以普通自爆', () => {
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
test('觉醒守卫：守着的狼自爆不成，被诱导的人也不出局，白天继续', () => {
  const roles: RoleName[] = ['awakenedGuard', 'seer', 'witch', v, v, v, 'wolf', 'awakenedWhiteWolfKing'];
  const t = new Play(roles).day().do({ type: 'wardByDay', seat: 1, target: 7 }, { type: 'selfDestruct', seat: 7 });
  assert.deepEqual([t.alive(7), t.s.phase.kind, t.seen('boomFailed').length], [true, 'speech', 1]);
  t.rejects({ type: 'selfDestruct', seat: 7 }, 'alreadyDone');
  const u = new Play(roles).day().do({ type: 'wardByDay', seat: 1, target: 2 }, { type: 'induce', seat: 8, target: 2 });
  assert.deepEqual([u.alive(2), u.s.phase.kind, u.seen('induceFailed').map((e) => e.seat), u.seen('revealed').length], [true, 'speech', [2], 0]);
});
test('觉醒守卫守着白痴：被放逐不翻牌；守着平票的人，替罪羊照样出局', () => {
  const t = new Play(['awakenedGuard', 'idiot', v, v, v, 'wolf']).day().do({ type: 'wardByDay', seat: 1, target: 2 }).vote(2);
  assert.equal(t.seen('idiotRevealed').length, 0);
  const g = new Play(['awakenedGuard', 'scapegoat', v, v, v, 'wolf']).day().do({ type: 'wardByDay', seat: 1, target: 2 });
  g.to('exileVote').do({ type: 'vote', seat: 1, target: 3 }, { type: 'vote', seat: 3, target: 1 }).next().to('exileVote').do({ type: 'vote', seat: 4, target: 1 }, { type: 'vote', seat: 5, target: 3 }).next();
  assert.equal(g.alive(2), false);
});

test('乌鸦：第二天放逐投票多一票，自己夜里出局也算；不能连续两晚选同一人，可以选自己', () => {
  const t = new Play(['crow', 'seer', 'witch', v, v, v, 'wolf', 'wolf']);
  t.to('crow').do({ type: 'curse', seat: 1, target: 4 }).knife(1).day().to('exileVote');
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

test('白猫：夜里被刀，公布时翻牌，活到当天放逐投票后；不能被投，自己可以投票', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'wolf']).knife(1).dawn();
  assert.deepEqual([t.seen('nightDeaths')[0].seats, t.seen('catRevealed').length, t.alive(1)], [[], 1, true]);
  t.to('exileVote').rejects({ type: 'vote', seat: 2, target: 1 }, 'badTarget').do({ type: 'vote', seat: 1, target: 7 }).next();
  assert.equal(t.alive(7), false);
  t.night(2, 'wolves');
  assert.deepEqual([t.alive(1), t.causes(1), t.seen('catLeaves').length], [false, ['departed'], 1]);
});
test('白猫被放逐：翻牌留下，当晚刀不死，到第二天放逐投票后出局', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'wolf']).day().vote(1);
  assert.deepEqual([t.alive(1), t.seen('exiled').length, t.seen('catRevealed').length], [true, 0, 1]);
  t.knife(1).day();
  assert.equal(t.alive(1), true);
  t.night(3, 'wolves');
  assert.equal(t.alive(1), false);
});
test('白猫翻牌后狼自爆：随即出局；最后一神是白猫、最后一狼被放逐：先算放逐，好人胜', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'wolf']).knife(1).day().do({ type: 'selfDestruct', seat: 7 }).to('wolves');
  assert.equal(t.alive(1), false);
  const last = new Play(['whiteCat', v, v, v, v, 'wolf']).knife(1).day().vote(6);
  assert.equal(last.s.winner, 'good');
  const lost = new Play(['whiteCat', v, v, v, v, 'wolf']).knife(1).day().vote(2);
  while (lost.s.phase.kind !== 'ended') lost.next();
  assert.equal(lost.s.winner, 'wolf');
});
test('觉醒隐狼模仿白猫：出局时也多活；不能模仿翻了牌的白猫', () => {
  const t = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'hiddenWolf']).to('hiddenWolf').do({ type: 'mimic', seat: 8, target: 1 }).day().vote(8);
  assert.equal(t.alive(8), true);
  const u = new Play(['whiteCat', 'seer', 'witch', v, v, v, 'wolf', 'hiddenWolf']).day().vote(1).to('hiddenWolf').rejects({ type: 'mimic', seat: 8, target: 1 }, 'badTarget');
  assert.equal(u.alive(1), true);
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
