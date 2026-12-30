// 机械装甲狼板：觉醒隐狼先学、先带刀，装甲狼在后；同一晚被两个人摄梦也出局
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { engine, type GameState } from '../src/index.ts';
import { Table } from './helpers.ts';

const [MIRROR, CROW, DREAMER, HUNTER, WITCH, V1, V2, V3, , , HIDDEN, ARMOR, W1, W2, W3] = Array.from({ length: 15 }, (_, i) => i + 1);
const mimic = (seat: number, target: number) => ({ type: 'mimic', seat, target });
const dream = (seat: number, target: number) => ({ type: 'dream', seat, target });
const table = (dead: number[] = []) => new Table('mechArmor', { dead });
/** 到第二夜的第一步，白天没有人出局 */
const nextNight = (t: Table) => {
  t.toSpeech().next();
  while (t.kind !== 'night') t.next();
  return t;
};
/** 觉醒隐狼、装甲狼第一夜各模仿一人，停在第二夜开头 */
const learned = (hidden: number | null, armor: number | null, first = V3) => {
  const t = table().to('dreamer').do(dream(DREAMER, first));
  if (hidden) t.to('hiddenWolf').do(mimic(HIDDEN, hidden));
  if (armor) t.to('armorWolf').do(mimic(ARMOR, armor));
  return nextNight(t.knife(null));
};

test('夜里的顺序：摄梦人先，然后觉醒隐狼、装甲狼、狼队、女巫，最后魔镜少女和乌鸦', () => {
  assert.deepEqual(table().s.steps, ['dreamer', 'hiddenWolf', 'armorWolf', 'wolves', 'witch', 'mirror', 'crow']);
});

test('小狼都出局后觉醒隐狼带刀；觉醒隐狼也出局了，才轮到装甲狼', () => {
  const both = table([W1, W2, W3]).to('wolves');
  both.rejects({ type: 'knife', seat: ARMOR, target: V1 }, 'noKnife');
  assert.equal(both.info(ARMOR), null);
  assert.notEqual(both.info(HIDDEN), null);
  assert.equal(both.do({ type: 'knife', seat: HIDDEN, target: V1 }).dawn().alive(V1), false);

  const last = table([W1, W2, W3, HIDDEN]).to('wolves');
  assert.equal(last.do({ type: 'knife', seat: ARMOR, target: V1 }).dawn().alive(V1), false);

  const early = table().to('wolves');
  for (const seat of [HIDDEN, ARMOR]) assert.equal(early.info(seat), null);
});

test('装甲狼要等觉醒隐狼出局公布以后，才知道自己带刀，看到的只有小狼', () => {
  const armed = (dead: number[]) => engine.armed(table(dead).to('wolves').s, ARMOR);
  assert.equal(armed([W1, W2, W3]), null);
  assert.deepEqual(armed([W1, W2, W3, HIDDEN]), { team: [W1, W2, W3] });
  const night: GameState = structuredClone(table([W1, W2, W3, HIDDEN]).to('wolves').s);
  night.players[HIDDEN - 1].out = false;
  assert.equal(engine.armed(night, ARMOR), null);
});

test('没带刀的装甲狼学了小狼，多的一刀也要等觉醒隐狼出局', () => {
  const t = table();
  t.to('armorWolf').do(mimic(ARMOR, W1));
  for (const x of [W1, W2, W3]) Object.assign(t.s.players[x - 1], { alive: false, out: true });
  nextNight(t).to('armorWolf').rejects({ type: 'extraKnife', seat: ARMOR, target: V1 }, 'noKnife');
  Object.assign(t.s.players[HIDDEN - 1], { alive: false, out: true });
  t.do({ type: 'extraKnife', seat: ARMOR, target: V1 }).to('wolves').do({ type: 'knife', seat: ARMOR, target: V2 }).dawn();
  assert.deepEqual([t.alive(V1), t.alive(V2)], [false, false]);
});

test('学到的技能在自己那一步用，不和对方见面', () => {
  const t = learned(DREAMER, MIRROR).to('dreamer');
  assert.equal(t.info(HIDDEN), null);
  t.to('hiddenWolf').do(dream(HIDDEN, V1)).to('armorWolf').do({ type: 'check', seat: ARMOR, target: V1 });
  assert.equal(t.to('mirror').info(ARMOR), null);
});

test('同一晚被摄梦人和学了摄梦的狼都摄到，就出局，解药也救不了；没撞到就没事', () => {
  for (const [hidden, armor] of [[DREAMER, null], [null, DREAMER]]) {
    const [step, seat] = hidden ? ['hiddenWolf', HIDDEN] as const : ['armorWolf', ARMOR] as const;
    const hit = learned(hidden, armor).to('dreamer').do(dream(DREAMER, V1)).to(step).do(dream(seat, V1)).knife(V1).to('witch').do({ type: 'save', seat: WITCH, target: V1 }).dawn();
    assert.equal(hit.alive(V1), false);
    assert.ok(hit.causes(V1).includes('dreamed'));
    const apart = learned(hidden, armor).to('dreamer').do(dream(DREAMER, V2)).to(step).do(dream(seat, V1)).knife(null).dawn();
    assert.deepEqual([apart.alive(V1), apart.alive(V2)], [true, true]);
  }
});

test('觉醒隐狼和装甲狼都学了摄梦，同一晚摄到同一人，他也出局', () => {
  const t = learned(DREAMER, DREAMER).to('dreamer').do(dream(DREAMER, V2)).to('hiddenWolf').do(dream(HIDDEN, V1)).to('armorWolf').do(dream(ARMOR, V1)).knife(null).dawn();
  assert.deepEqual([t.alive(V1), t.alive(V2)], [false, true]);
});

test('先后两晚被不同的人摄到，也出局', () => {
  assert.equal(learned(DREAMER, null, V1).to('dreamer').do(dream(DREAMER, V2)).to('hiddenWolf').do(dream(HIDDEN, V1)).knife(null).dawn().alive(V1), false);
});

test('狼学来的摄梦能挡刀、挡毒，每晚必须摄一人，自己夜里出局时梦游的人跟着出局', () => {
  const safe = learned(DREAMER, null).to('dreamer').do(dream(DREAMER, V2)).to('hiddenWolf').do(dream(HIDDEN, V1)).knife(V1).to('witch').do({ type: 'poison', seat: WITCH, target: V1 }).dawn();
  assert.equal(safe.alive(V1), true);
  const forced = learned(DREAMER, null).to('hiddenWolf').next();
  assert.equal(forced.last('dream')!.by, HIDDEN);
  const gone = learned(DREAMER, null).to('dreamer').do(dream(DREAMER, V2)).to('hiddenWolf').do(dream(HIDDEN, V1)).knife(null).to('witch').do({ type: 'poison', seat: WITCH, target: HIDDEN }).dawn();
  assert.deepEqual([gone.alive(HIDDEN), gone.alive(V1), gone.alive(V2)], [false, false, true]);
});

test('装甲狼模仿觉醒隐狼：觉醒隐狼学了什么就学到什么，同一晚也算；没学过就当作小狼', () => {
  const t = learned(CROW, HIDDEN);
  assert.equal(t.s.players[ARMOR - 1].disguise, 'crow');
  t.to('armorWolf').do({ type: 'curse', seat: ARMOR, target: V1 });
  // 没学过：当作学了小狼，反过来也一样
  for (const [x, seat] of [[learned(null, HIDDEN), ARMOR], [learned(ARMOR, null), HIDDEN]] as const) {
    assert.equal(x.last('mimic')!.result, 'wolf');
    assert.equal(x.s.players[seat - 1].disguise, 'wolf');
    assert.deepEqual(x.s.players[seat - 1].granted.map((g) => g.skill), ['extraKnife']);
  }
});

test('学了女巫只有毒药，学了猎人出局能开枪', () => {
  learned(WITCH, HUNTER).to('hiddenWolf').rejects({ type: 'save', seat: HIDDEN, target: V1 }, 'noSkill').do({ type: 'poison', seat: HIDDEN, target: V1 });
  const shot = learned(null, HUNTER).knife(ARMOR).dawn();
  assert.equal(shot.kind, 'skills');
  shot.do({ type: 'shoot', seat: ARMOR, target: V1 });
  assert.equal(shot.alive(V1), false);
});

test('两只狼都算狼人：小狼出局后还有觉醒隐狼或装甲狼在场，好人就还没赢', () => {
  assert.equal(table([W1, W2, W3, HIDDEN]).to('witch').do({ type: 'poison', seat: WITCH, target: ARMOR }).dawn().s.winner, 'good');
  assert.equal(table([W1, W2, W3]).to('witch').do({ type: 'poison', seat: WITCH, target: HIDDEN }).dawn().s.winner, null);
});
