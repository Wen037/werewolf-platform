import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Table } from './helpers.ts';
import { engine } from './api.ts';
import { Play } from './play.ts';

const v = 'villager';
const table = () => new Play(['guard', 'dreamer', 'witch', 'poisoner', v, v, v, v, 'wolfBeauty', 'eclipseConsort', 'wolf', 'wolf']);

// Each row gives the players who should leave. Seat 6 sleepwalks when seat 5 is not chosen.
const cases: [string, number[]][] = [
  ['knife guard', []], ['knife save', []], ['knife dream', []], ['knife poison', [5]],
  ['knife guard save', [5]], ['knife poison save', [5]], ['knife guard poison', [5]],
  ['knife dream poison', []], ['knife dream guard', []], ['guard poison', [5]], ['dream poison', []],
  ['eclipse guard knife', [5]], ['eclipse poison', [4]], ['eclipse save knife', []],
  ['charm guard', [5, 9]], ['charm dream', [5, 9]], ['charm knife save', [5, 9]],
];
for (const [label, out] of cases) test('Night interactions: ' + label, () => {
  const t = table();
  const has = (name: string) => label.split(' ').includes(name);
  if (has('eclipse')) t.to('eclipseConsort').do({ type: 'eclipse', seat: 10, target: 5 });
  if (has('guard')) t.to('guard').do({ type: 'guard', seat: 1, target: 5 });
  t.to('dreamer').do({ type: 'dream', seat: 2, target: has('dream') ? 5 : 6 });
  if (has('knife')) t.knife(5);
  if (has('charm')) t.to('wolfBeauty').do({ type: 'charm', seat: 9, target: 5 });
  if (has('save')) t.to('witch').do({ type: 'save', seat: 3, target: 5 });
  if (has('poison') || has('charm')) t.to('poisoner').do({ type: 'poison', seat: 4, target: has('charm') ? 9 : 5 });
  t.dawn();
  assert.deepEqual(t.s.players.filter((p) => !p.alive).map((p) => p.seat), out);
});

test('The last god is knifed before the last wolf is poisoned', () => {
  const t = new Table('classic', { dead: [1, 3, 4, 9, 10, 11] });
  t.knife(6).to('witch').do({ type: 'poison', seat: 6, target: 12 }).dawn();
  assert.equal(t.s.winner, 'wolf');
});

test('A reflected poison reaches a witch who was also attacked', () => {
  const t = new Table('mirror', { rules: { wolfGuard: 'bounces' } });
  t.to('hiddenWolf').do({ type: 'mimic', seat: 12, target: 4 }).toSpeech().next().next();
  t.to('guard').do({ type: 'guard', seat: 4, target: 2 });
  t.to('hiddenWolf').do({ type: 'guard', seat: 12, target: 5 }).knife(2);
  t.to('witch').do({ type: 'poison', seat: 2, target: 5 }).dawn();
  assert.deepEqual(t.causes(2), ['poison']);
  assert.equal(t.alive(5), true);
});

test('The Hunter, Wolf King and Wolf Beauty leave together, with different exit rights', () => {
  const t = new Play(['hunter', 'witch', 'seer', v, v, v, v, 'wolfBeauty', 'wolfKing', 'wolf']);
  t.knife(1).to('wolfBeauty').do({ type: 'charm', seat: 8, target: 9 });
  t.to('witch').do({ type: 'poison', seat: 2, target: 8 }).dawn();
  assert.deepEqual(t.s.players.filter((p) => p.out).map((p) => p.seat), [1, 8, 9]);
  assert.deepEqual(t.causes(9), ['lovesick']);
  assert.deepEqual(engine.exitStatus(t.s, 1)?.skills, ['shoot']);
  assert.deepEqual(engine.exitStatus(t.s, 9)?.skills, []);
});

test('The Scapegoat survives the second tie under an Awakened Guard only', () => {
  for (const absolute of [false, true]) {
    const t = new Play([absolute ? 'awakenedGuard' : 'guard', 'scapegoat', 'seer', v, v, v, 'wolf', 'wolf']);
    t.to(absolute ? 'awakenedGuard' : 'guard').do({ type: 'guard', seat: 1, target: 2 }).day();
    for (let round = 1; round <= 2; round++) {
      t.to('exileVote');
      if (t.s.phase.kind !== 'exileVote') throw Error('missing vote');
      for (const seat of t.s.phase.voters) t.do({ type: 'vote', seat, target: seat === 1 ? 4 : seat === 3 ? 5 : null });
      t.next();
    }
    assert.equal(t.alive(2), absolute);
  }
});
