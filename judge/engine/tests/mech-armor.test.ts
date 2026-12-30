// 机械装甲狼板：机械狼先学、先带刀，装甲狼在后；同一晚被两个人摄梦也出局
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engine, type GameState } from '../src/index.ts';
import { Table } from './helpers.ts';

const [MIRROR, CROW, DREAMER, HUNTER, WITCH, V1, V2, V3, , , MECH, ARMOR, W1, W2, W3] = Array.from({ length: 15 }, (_, i) => i + 1);
const mimic = (seat: number, target: number) => ({ type: 'mimic', seat, target });
const dream = (seat: number, target: number) => ({ type: 'dream', seat, target });
const table = (dead: number[] = []) => new Table('mechArmor', { dead });
/** 到第二夜的第一步，白天没有人出局 */
const nextNight = (t: Table) => {
  t.toSpeech().next();
  while (t.kind !== 'night') t.next();
  return t;
};
/** 机械狼、装甲狼第一夜各模仿一人，停在第二夜开头 */
const learned = (mech: number | null, armor: number | null, first = V3) => {
  const t = table();
  if (mech) t.to('mechWolf').do(mimic(MECH, mech));
  if (armor) t.to('armorWolf').do(mimic(ARMOR, armor));
  return nextNight(t.to('dreamer').do(dream(DREAMER, first)).knife(null));
};

test('夜里的顺序：机械狼先，装甲狼后，然后才是神和狼队', () => {
  assert.deepEqual(table().s.steps, ['mechWolf', 'armorWolf', 'mirror', 'dreamer', 'crow', 'wolves', 'witch']);
});

test('小狼都出局后机械狼带刀；机械狼也出局了，才轮到装甲狼', () => {
  const both = table([W1, W2, W3]).to('wolves');
  both.rejects({ type: 'knife', seat: ARMOR, target: V1 }, 'noKnife');
  assert.equal(both.info(ARMOR), null);
  assert.notEqual(both.info(MECH), null);
  assert.equal(both.do({ type: 'knife', seat: MECH, target: V1 }).dawn().alive(V1), false);

  const last = table([W1, W2, W3, MECH]).to('wolves');
  assert.equal(last.do({ type: 'knife', seat: ARMOR, target: V1 }).dawn().alive(V1), false);

  const early = table().to('wolves');
  for (const seat of [MECH, ARMOR]) assert.equal(early.info(seat), null);
});

test('装甲狼要等机械狼出局公布以后，才知道自己带刀，看到的只有小狼', () => {
  const armed = (dead: number[]) => engine.armed(table(dead).to('wolves').s, ARMOR);
  assert.equal(armed([W1, W2, W3]), null);
  assert.deepEqual(armed([W1, W2, W3, MECH]), { team: [W1, W2, W3] });
  const night: GameState = structuredClone(table([W1, W2, W3, MECH]).to('wolves').s);
  night.players[MECH - 1].out = false;
  assert.equal(engine.armed(night, ARMOR), null);
});

test('没带刀的装甲狼学了小狼，多的一刀也要等机械狼出局', () => {
  const t = table();
  t.to('armorWolf').do(mimic(ARMOR, W1));
  for (const x of [W1, W2, W3]) Object.assign(t.s.players[x - 1], { alive: false, out: true });
  nextNight(t).to('wolves').rejects({ type: 'extraKnife', seat: ARMOR, target: V1 }, 'noKnife');
});

test('学到的技能在自己那一步用，不和对方见面', () => {
  const t = learned(DREAMER, MIRROR).to('mechWolf').do(dream(MECH, V1)).to('armorWolf').do({ type: 'check', seat: ARMOR, target: V1 });
  assert.equal(t.to('dreamer').info(MECH), null);
  assert.equal(t.info(ARMOR), null);
});

test('同一晚被摄梦人和学了摄梦的狼都摄到，就出局，解药也救不了；没撞到就没事', () => {
  for (const [mech, armor] of [[DREAMER, null], [null, DREAMER]]) {
    const [step, seat] = mech ? ['mechWolf', MECH] as const : ['armorWolf', ARMOR] as const;
    const hit = learned(mech, armor).to(step).do(dream(seat, V1)).to('dreamer').do(dream(DREAMER, V1)).knife(V1).to('witch').do({ type: 'save', seat: WITCH, target: V1 }).dawn();
    assert.equal(hit.alive(V1), false);
    assert.ok(hit.causes(V1).includes('dreamed'));
    const apart = learned(mech, armor).to(step).do(dream(seat, V1)).to('dreamer').do(dream(DREAMER, V2)).knife(null).dawn();
    assert.deepEqual([apart.alive(V1), apart.alive(V2)], [true, true]);
  }
});

test('机械狼和装甲狼都学了摄梦，同一晚摄到同一人，他也出局', () => {
  const t = learned(DREAMER, DREAMER).to('mechWolf').do(dream(MECH, V1)).to('armorWolf').do(dream(ARMOR, V1)).to('dreamer').do(dream(DREAMER, V2)).knife(null).dawn();
  assert.deepEqual([t.alive(V1), t.alive(V2)], [false, true]);
});

test('先后两晚被不同的人摄到，也出局', () => {
  assert.equal(learned(DREAMER, null, V1).to('mechWolf').do(dream(MECH, V1)).to('dreamer').do(dream(DREAMER, V2)).knife(null).dawn().alive(V1), false);
});

test('狼学来的摄梦能挡刀、挡毒，每晚必须摄一人，自己夜里出局时梦游的人跟着出局', () => {
  const safe = learned(DREAMER, null).to('mechWolf').do(dream(MECH, V1)).to('dreamer').do(dream(DREAMER, V2)).knife(V1).to('witch').do({ type: 'poison', seat: WITCH, target: V1 }).dawn();
  assert.equal(safe.alive(V1), true);
  const forced = learned(DREAMER, null).to('mechWolf').next();
  assert.equal(forced.last('dream')!.by, MECH);
  const gone = learned(DREAMER, null).to('mechWolf').do(dream(MECH, V1)).to('dreamer').do(dream(DREAMER, V2)).knife(null).to('witch').do({ type: 'poison', seat: WITCH, target: MECH }).dawn();
  assert.deepEqual([gone.alive(MECH), gone.alive(V1), gone.alive(V2)], [false, false, true]);
});

test('装甲狼模仿机械狼：机械狼学了什么就学到什么，同一晚也算；没学过就当作小狼', () => {
  const t = learned(CROW, MECH);
  assert.equal(t.s.players[ARMOR - 1].disguise, 'crow');
  t.to('armorWolf').do({ type: 'curse', seat: ARMOR, target: V1 });
  // 没学过：当作学了小狼，反过来也一样
  for (const [x, seat] of [[learned(null, MECH), ARMOR], [learned(ARMOR, null), MECH]] as const) {
    assert.equal(x.last('mimic')!.result, 'wolf');
    assert.equal(x.s.players[seat - 1].disguise, 'wolf');
    assert.deepEqual(x.s.players[seat - 1].granted.map((g) => g.skill), ['extraKnife']);
  }
});

test('学了女巫只有毒药，学了猎人出局能开枪', () => {
  learned(WITCH, HUNTER).to('mechWolf').rejects({ type: 'save', seat: MECH, target: V1 }, 'noSkill').do({ type: 'poison', seat: MECH, target: V1 });
  const shot = learned(null, HUNTER).knife(ARMOR).dawn();
  assert.equal(shot.kind, 'skills');
  shot.do({ type: 'shoot', seat: ARMOR, target: V1 });
  assert.equal(shot.alive(V1), false);
});

test('两只狼都算狼人：小狼出局后还有机械狼或装甲狼在场，好人就还没赢', () => {
  assert.equal(table([W1, W2, W3, MECH]).to('witch').do({ type: 'poison', seat: WITCH, target: ARMOR }).dawn().s.winner, 'good');
  assert.equal(table([W1, W2, W3]).to('witch').do({ type: 'poison', seat: WITCH, target: MECH }).dawn().s.winner, null);
});
