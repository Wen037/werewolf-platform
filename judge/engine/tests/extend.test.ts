// 加新角色：预女猎白混、狼王守卫，以及只在测试里定义的猎魔人和咒狐
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Shoot } from '../src/content/skills/days.ts';
import {
  apply, boardProblems, content, Engine, GodRole, newGame, nightInfo, PassiveSkill, ThirdPartyRole,
  type Action, type Content, type GameContext, type GameState, type GameView, type TargetedListener, type WinCondition,
} from './api.ts';
import { WinJudge } from '../src/core/judge.ts';
import { Match } from '../src/core/match.ts';
import { Table } from './helpers.ts';

// ── 预女猎白混（8 号孤独少女） ──
test('孤独少女崇拜狼人：狼胜时一起赢，好人胜时一起输', () => {
  const start = () => new Table('classicMixed', { dead: [9, 10, 12, 2, 5] }).do({ type: 'worship', seat: 8, target: 4 });
  const good = start().toSpeech().exile(4);
  assert.equal(good.s.winner, 'good');
  assert.ok(!good.s.winners.includes(8) && good.s.winners.includes(7));
  const wolf = start().knife(7).toSpeech().next().next().knife(8).dawn();
  assert.equal(wolf.s.winner, 'wolf');
  assert.deepEqual(wolf.s.winners, [4, 8, 9, 10, 12]);
});
test('孤独少女：屠民需要她出局；预言家查为好人；首夜不选则随机，只能选一次', () => {
  const t = new Table('classicMixed', { dead: [2, 5] }).knife(7).to('seer').do({ type: 'check', seat: 11, target: 8 });
  assert.equal(t.last('check')!.result, 'good');
  const idol = t.s.players[7].follows;
  assert.ok(idol !== null && idol !== 8);
  t.toSpeech().next().next();
  assert.equal(t.s.winner, null);
  t.to('lonelyGirl').rejects({ type: 'worship', seat: 8, target: 1 }, 'notThisNight');
});

test('警长票数由板子决定', () => {
  const s = newGame({ board: 'classic', seed: 1, rules: { sheriffVotes: 2 } });
  assert.equal(s.rules.sheriffVotes, 2);
  assert.equal(newGame({ board: 'classic', seed: 1 }).rules.sheriffVotes, 1.5);
});

// ── 狼王守卫（3 猎人，12 狼王） ──
test('狼王：被放逐能带人，被带走的猎人还能开枪；被毒、自爆不能', () => {
  const t = new Table('wolfKing').toSpeech().exile(12).do({ type: 'shoot', seat: 12, target: 3 }).do({ type: 'shoot', seat: 3, target: 9 });
  assert.equal(t.alive(9), false);
  const boom = new Table('wolfKing').toSpeech().do({ type: 'selfDestruct', seat: 12 });
  boom.rejects({ type: 'shoot', seat: 12, target: 3 }, 'noSkill');
  const poisoned = new Table('wolfKing').to('witch').do({ type: 'poison', seat: 2, target: 12 }).dawn().next();
  poisoned.rejects({ type: 'shoot', seat: 12, target: 3 }, 'noSkill');
});

test('以后加摄梦人：只加一个死因，出局后本人就能看到被梦的原因', () => {
  const more: Content = { ...content, causes: { ...content.causes, dreamed: { noExitSkill: true } } };
  const e = new Engine(more);
  let s = new Table('wolfKing').to('hunter').s;
  new Match(more, s).context.attack('dreamed', 12);
  while (s.phase.kind !== 'skills') s = e.apply(s, { type: 'next' });
  assert.deepEqual(e.exitStatus(s, 12), { skills: [], blocked: ['dreamed'] });
});

// ── 狼美人 ──
test('狼美人被枪杀也带人殉情；猎人跟着殉情则不能开枪', () => {
  // 1 猎人 2 女巫 3、4 平民 5 猎人 6 狼 7 狼美人
  const roles = ['hunter', 'witch', 'villager', 'villager', 'hunter', 'wolf', 'wolfBeauty'];
  let s = newGame({ board: { roles, rules: { sheriff: false } }, seed: 1, roles });
  const until = (done: () => boolean) => { while (!done()) s = apply(s, { type: 'next' }); };
  until(() => s.phase.kind === 'night' && s.steps[s.phase.step] === 'wolves');
  s = apply(s, { type: 'wolfVote', seat: 6, target: 1 });
  s = apply(s, { type: 'wolfVote', seat: 7, target: 1 });
  s = apply(s, { type: 'next' });
  s = apply(s, { type: 'charm', seat: 7, target: 5 });
  until(() => s.phase.kind === 'skills');
  s = apply(s, { type: 'shoot', seat: 1, target: 7 });
  assert.deepEqual(s.players[4].causes, ['lovesick']);
  assert.throws(() => apply(s, { type: 'shoot', seat: 5, target: 6 }), { code: 'noSkill' });
});

// ── 胜利优先级 ──
test('胜利优先级：先行动的先达成；同时出局只判一次，狼人在前', () => {
  // 狼刀最后一民，女巫同夜毒最后一狼：狼先行动，狼胜
  const t = new Table('classic', { dead: [9, 10, 12, 2, 5, 7] }).knife(8).to('witch').do({ type: 'poison', seat: 6, target: 4 }).dawn();
  assert.equal(t.s.winner, 'wolf');
  // 测试用技能：同时带走最后一民和最后一狼
  class ShootTwo extends Shoot {
    override useOnExit(g: GameContext) {
      return g.strike([4, 8], 'shot');
    }
  }
  const shoot = new ShootTwo();
  const hunter = new GodRole({ skills: [shoot] });
  const both = new Engine({
    ...content, roles: { seer: content.roles.seer, wolf: content.roles.wolf, villager: content.roles.villager, idiot: content.roles.idiot, witch: content.roles.witch, hunter },
    skills: { ...content.skills, shoot }, boards: { classic: content.boards.classic },
  });
  let s = new Table('classic', { dead: [9, 10, 12, 2, 5, 7] }).toSpeech().exile(3).s;
  s = both.apply(s, { type: 'shoot', seat: 3, target: 4 });
  assert.equal(s.winner, 'wolf');
});

// ── 只加内容，不改流程 ──
/** 咒狐：被预言家查验就出局 */
class Exposed extends PassiveSkill implements TargetedListener {
  readonly id = 'exposed';
  onTargeted(g: GameContext, me: number, skill: string, by: number) {
    if (skill === 'checkCamp') g.attack('exposed', me, by);
  }
}
/** 任一方达成条件时，咒狐还在场就是咒狐赢 */
class FoxSurvives implements WinCondition {
  readonly camp = 'fox';
  reached(g: GameView) {
    const others = Object.values(content.wins).filter((w, i) => g.s.wins.includes(Object.keys(content.wins)[i]));
    return g.s.players.some((p) => p.alive && g.campOf(p.seat) === 'fox') && others.some((w) => w.reached(g));
  }
}
const exposed = new Exposed();
const more = {
  ...content,
  causes: { ...content.causes, exposed: {} },
  skills: { ...content.skills, exposed },
  wins: { ...content.wins, foxSurvives: new FoxSurvives() },
  roles: {
    ...content.roles,
    fox: new ThirdPartyRole('fox', { seenAs: 'good', immune: ['knife'], skills: [exposed], wins: ['foxSurvives'], settlesLast: true }),
  },
  boards: { demo: { roles: ['seer', 'witch', 'witcher', 'fox', 'villager', 'villager', 'wolf', 'wolf'] } },
} satisfies Content;
const engine = new Engine(more);
const play = (...acts: (Action | string)[]) => {
  let s: GameState = engine.newGame({ board: 'demo', seed: 1, roles: more.boards.demo.roles });
  for (const a of acts) {
    if (typeof a !== 'string') s = engine.apply(s, a);
    else if (a === 'dawn') while (s.phase.kind === 'night') s = engine.apply(s, { type: 'next' });
    else if (a === 'night') while (s.phase.kind !== 'night') s = engine.apply(s, { type: 'next' });
    else while (s.phase.kind !== 'night' || s.steps[s.phase.step] !== a) s = engine.apply(s, { type: 'next' });
  }
  return s;
};
const wolves = (target: number): Action[] => [7, 8].map((seat) => ({ type: 'wolfVote', seat, target }));

test('猎魔人：放进自定义板子也一样', () => {
  assert.equal(play('witch', { type: 'poison', seat: 2, target: 3 }, 'dawn').players[2].alive, true);
  assert.throws(() => play('witcher', { type: 'hunt', seat: 3, target: 7 }), { code: 'notThisNight' });
  assert.equal(play('dawn', 'night', 'witcher', { type: 'hunt', seat: 3, target: 7 }, 'dawn').players[6].alive, false);
  assert.equal(play('dawn', 'night', 'witcher', { type: 'hunt', seat: 3, target: 5 }, 'dawn').players[2].alive, false);
});
test('咒狐：第三方，刀不死，查出局；别人达成条件时他还在场就是他赢', () => {
  assert.equal(play('wolves', ...wolves(4), 'dawn').players[3].alive, true);
  assert.equal(play('seer', { type: 'check', seat: 1, target: 4 }, 'dawn').players[3].alive, false);
  const end = play('wolves', ...wolves(5), 'dawn', 'night', 'wolves', ...wolves(6), 'dawn');
  assert.equal(end.winner, 'fox');
  // 狼刀最后一民，同夜咒狐被毒：按咒狐最后出局算，还是咒狐胜
  const same = play('wolves', ...wolves(5), 'dawn', 'night', 'wolves', ...wolves(6), 'witch', { type: 'poison', seat: 2, target: 4 }, 'dawn');
  assert.equal(same.winner, 'fox');
});
test('流程代码里没有任何角色、技能、板子的名字', () => {
  const names = [...Object.keys(content.roles), ...Object.keys(content.skills), ...Object.keys(content.boards)];
  for (const layer of ['core', 'contract']) {
    const dir = new URL(`../src/${layer}/`, import.meta.url);
    for (const file of readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'))) {
      const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '');
      // wolf、villager 也是阵营和类别的名字，在角色的基类里出现是对的
      const found = names.filter((n) => code.includes(`'${n}'`) && !(file === 'role.ts' && ['wolf', 'villager'].includes(n)));
      assert.deepEqual(found, [], file);
      assert.ok(!/from '[./]+content\/(?!\.)/.test(code), `${file} 引用了 content`);
      if (layer === 'contract') assert.ok(!code.includes('/core/'), `${file} 引用了 core`);
    }
  }
});
test('技能提到不存在的技能或死因：一用到就报错，不会悄悄失效', () => {
  const g = new Match(content, newGame({ board: 'classic', seed: 1 })).context;
  assert.throws(() => g.anyoneHas('wolfVotes'), /不存在的技能 wolfVotes/);
  assert.throws(() => g.usage(1, 'cloack'), /不存在的技能 cloack/);
  assert.throws(() => g.attack('knive', 1), /不存在的死因 knive/);
});
test('服务只拿自己要的接口：胜负判定可以脱离整局单独测', () => {
  const s = newGame({ board: 'classic', seed: 1 });
  const wins = { x: { camp: 'wolf', reached: () => true } };
  new WinJudge({ s: Object.assign(s, { wins: ['x'] }), content: { ...content, wins }, context: new Match(content, s).context }).check();
  assert.equal(s.winner, 'wolf');
});
test('内容写错时启动就报错', () => {
  class Forgotten extends PassiveSkill {
    readonly id = 'forgotten';
  }
  const bad = { ...content, roles: { ...content.roles, seer: new GodRole({ skills: [new Forgotten()] }) } };
  assert.throws(() => new Engine(bad), /没有登记的技能 forgotten/);
  const missing = { ...content, nightOrder: content.nightOrder.filter((x) => x !== 'seer') };
  assert.throws(() => new Engine(missing), /夜间总顺序漏了 \w+ 的 seer/);
});

// ── 自定义板子 ──
test('自定义板子：人数、角色随便配，夜间顺序和默认规则自动补上', () => {
  const six = newGame({ board: { roles: ['seer', 'witch', 'villager', 'villager', 'wolf', 'gargoyle'] }, seed: 1 });
  assert.equal(six.players.length, 6);
  assert.deepEqual(six.steps, ['gargoyle', 'wolves', 'witch', 'seer']);
  assert.deepEqual(six.rules, { sheriff: true, sheriffVotes: 1.5, guardSaveClash: true, verdictTimeout: 'disqualify', badgeLostAtSelfDestruct: 1, guessRoles: false, witchSelfSave: 'firstNight' });
  assert.equal(newGame({ board: 'classic', seed: 1 }).rules.witchSelfSave, 'never');
});
test('自定义板子有问题时不能开局，并说明原因', () => {
  assert.deepEqual(boardProblems({ roles: ['seer', 'dragon'] }), [{ code: 'unknownRole', what: 'dragon' }]);
  assert.ok(boardProblems({ roles: ['seer', 'villager'] }).some((x) => x.code === 'needTwoCamps'));
  assert.deepEqual(boardProblems({ roles: ['seer', 'wolf'], rules: { witchSelfSave: 'maybe' } }), [{ code: 'badRule', what: 'witchSelfSave' }]);
  assert.throws(() => newGame({ board: { roles: ['wolf', 'wolf'] }, seed: 1 }), { code: 'badBoard' });
});
test('女巫自救是板子的规则：不能、仅首夜、一直可以', () => {
  // 座位：1 女巫 2 预言家 3、4 平民 5 狼
  const roles = ['witch', 'seer', 'villager', 'villager', 'wolf'];
  const tryNight = (witchSelfSave: string, night: number) => {
    let s = newGame({ board: { roles, rules: { witchSelfSave } }, seed: 1, roles });
    const go = (step: string) => { while (s.phase.kind !== 'night' || s.steps[s.phase.step] !== step) s = apply(s, { type: 'next' }); };
    if (night === 2) { go('seer'); s = apply(s, { type: 'next' }); }
    go('wolves');
    s = apply(s, { type: 'wolfVote', seat: 5, target: 1 });
    go('witch');
    const offered = (nightInfo(s, 1)!.canSave as number[]).includes(1);
    try { apply(s, { type: 'save', seat: 1, target: 1 }); } catch { assert.equal(offered, false); return false; }
    assert.equal(offered, true);
    return true;
  };
  assert.deepEqual(['never', 'firstNight', 'always'].map((r) => [tryNight(r, 1), tryNight(r, 2)]), [[false, false], [true, false], [true, true]]);
});
test('没有警长的板子：天亮直接公布死讯；屠城：只剩一类好人还不算输', () => {
  const roles = ['seer', 'villager', 'villager', 'wolf'];
  let s = newGame({ board: { roles, rules: { sheriff: false }, wins: ['wolfKillAll', 'goodKillWolves'] }, seed: 1, roles });
  s = apply(s, { type: 'wolfVote', seat: 4, target: 1 });
  while (s.phase.kind === 'night') s = apply(s, { type: 'next' });
  assert.equal(s.phase.kind, 'skills');
  assert.equal(s.winner, null);
});
