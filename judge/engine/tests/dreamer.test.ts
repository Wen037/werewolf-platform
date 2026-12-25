// 狼王摄梦人：1 预言家 2 女巫 3 猎人 4 摄梦人 5–8 平民 9–11 狼 12 狼王
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, engine, newGame, score, type RoleName } from './api.ts';
import { Table } from './helpers.ts';

const nextNight = (t: Table) => t.toSpeech().next().next();
const dream = (t: Table, target: number) => t.to('dreamer').do({ type: 'dream', seat: 4, target });
const poison = (t: Table, target: number) => t.to('witch').do({ type: 'poison', seat: 2, target });

test('摄梦人在狼人之前行动，不能选自己；没选就随机选一名其他人', () => {
  const t = new Table('dreamer');
  assert.deepEqual(t.s.steps, ['dreamer', 'wolves', 'witch', 'hunter', 'seer']);
  t.rejects({ type: 'dream', seat: 4, target: 4 }, 'notSelf').next();
  const { by, target } = t.last('dream')!;
  assert.equal(by, 4);
  assert.notEqual(target, 4);
});

test('梦游的人当晚不怕刀和毒；女巫照样看到刀口；守住好人加分', () => {
  const t = dream(new Table('dreamer'), 5).knife(5).to('witch');
  assert.deepEqual(t.info(2)!.knives, [5]);
  poison(t, 5).dawn();
  assert.equal(t.alive(5), true);
  while (t.kind !== 'ended') t.next();
  assert.ok(score(t.s).find((x) => x.seat === 4)!.items.some((x) => x.key === 'skillGood' && x.target === 5 && x.night === 1));
});

test('连续两晚梦游就出局，解药救不了；隔一晚不会', () => {
  const t = dream(nextNight(dream(new Table('dreamer'), 5)), 5).knife(5).to('witch').do({ type: 'save', seat: 2, target: 5 }).dawn();
  assert.equal(t.alive(5), false);
  assert.ok(t.causes(5).includes('dreamed'));
  const apart = dream(nextNight(dream(nextNight(dream(new Table('dreamer'), 5)), 6)), 5).dawn();
  assert.deepEqual([apart.alive(5), apart.alive(6)], [true, true]);
});

test('摄梦人看得到自己昨晚选了谁', () => {
  const t = new Table('dreamer');
  assert.deepEqual(t.info(4), { dreamt: null });
  assert.deepEqual(nextNight(dream(t, 5)).to('dreamer').info(4), { dreamt: 5 });
});

test('摄梦人夜里中刀或被毒，当晚梦游的人跟着出局；被救就不会', () => {
  const knifed = dream(new Table('dreamer'), 9).knife(4).dawn();
  assert.deepEqual([knifed.alive(4), knifed.alive(9), knifed.causes(9)], [false, false, ['dreamed']]);
  const poisoned = poison(dream(new Table('dreamer'), 5).knife(null), 4).dawn();
  assert.deepEqual([poisoned.alive(4), poisoned.alive(5)], [false, false]);
  const saved = dream(new Table('dreamer'), 5).knife(4).to('witch').do({ type: 'save', seat: 2, target: 4 }).dawn();
  assert.deepEqual([saved.alive(4), saved.alive(5)], [true, true]);
});

test('摄梦人白天出局，梦游的人没事', () => {
  const t = dream(new Table('dreamer'), 5).toSpeech().exile(4).next();
  assert.deepEqual([t.alive(4), t.alive(5)], [false, true]);
});

test('因梦游出局的猎人和狼王不能开枪', () => {
  for (const seat of [3, 12]) {
    const t = dream(nextNight(dream(new Table('dreamer'), seat)), seat).knife(null).dawn();
    assert.equal(t.kind, 'skills');
    assert.deepEqual(engine.exitStatus(t.s, seat), { skills: [], blocked: ['dreamed'] });
    t.rejects({ type: 'shoot', seat, target: 6 }, 'noSkill');
  }
});

test('猎人第一晚梦游又被毒，不会出局，枪也还在', () => {
  const t = poison(dream(new Table('dreamer'), 3), 3).to('hunter');
  assert.deepEqual(t.info(3), { canShoot: true });
  assert.equal(t.dawn().alive(3), true);
});

test('觉醒隐狼学了摄梦：和摄梦人先后两晚摄同一人，也会出局；同一晚都摄他不会', () => {
  // 1 摄梦人 2 预言家 3–6 平民 7 狼 8 觉醒隐狼
  const roles: RoleName[] = ['dreamer', 'seer', 'villager', 'villager', 'villager', 'villager', 'wolf', 'hiddenWolf'];
  const play = (...picks: [number, number][]) => {
    let s = newGame({ board: { roles, rules: { sheriff: false } }, seed: 1, roles });
    const to = (step: string) => { while (!(s.phase.kind === 'night' && s.steps[s.phase.step] === step)) s = apply(s, { type: 'next' }); };
    to('hiddenWolf');
    s = apply(s, { type: 'mimic', seat: 8, target: 1 });
    for (const [mine, theirs] of [[0, 6] as const, ...picks]) {
      if (mine) {
        to('hiddenWolf');
        s = apply(s, { type: 'dream', seat: 8, target: mine });
      }
      to('dreamer');
      s = apply(s, { type: 'dream', seat: 1, target: theirs });
      const night = s.round;
      while (s.phase.kind === 'night' && s.round === night) s = apply(s, { type: 'next' });
    }
    return s.players.map((p) => p.alive);
  };
  assert.equal(play([3, 5], [4, 3])[2], false);
  assert.equal(play([5, 3], [3, 4])[2], false);
  assert.equal(play([3, 3])[2], true);
});
