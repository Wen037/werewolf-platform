// 蒙面人（大师愚者）的规则，逐条对照手册
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Table } from './helpers.ts';

const [MIRROR, POISONER, MASKED, HUNTER, V1, , , , W1, W2, KING, THIEF] = Array.from({ length: 12 }, (_, i) => i + 1);
const rules = { firstKnife: true };
const others = [MIRROR, POISONER, HUNTER];
const poison = (target: number) => ({ type: 'poison', seat: POISONER, target });
/** 盗宝大师选平民，免得随机选到摄梦人 */
const villagerCard = (t: Table) => (t.alive(THIEF) ? t.to('treasureMaster').do({ type: 'pickCard', seat: THIEF, choice: 'villager' }) : t);
/** 第一夜中刀 */
const hurt = (dead: number[] = []) => villagerCard(new Table('treasure', { dead, rules })).knife(MASKED);
const shown = (t: Table, seat: number) => t.s.log.some((e) => e.public && e.type === 'revealed' && e.seat === seat);
const boom = (seat: number) => ({ type: 'selfDestruct', seat });

test('夜里出局不公布，发完言翻牌出局', () => {
  const t = hurt().toSpeech();
  assert.deepEqual([t.alive(MASKED), t.last('nightDeaths')!.seats, shown(t, MASKED)], [true, [], false]);
  t.next();
  assert.equal(t.alive(MASKED), false);
  assert.equal(t.last('revealed')!.role, 'maskedMan');
});

test('白天被放逐，没有负伤，直接出局，不翻牌', () => {
  const t = new Table('treasure').toSpeech().exile(MASKED);
  assert.deepEqual([t.alive(MASKED), shown(t, MASKED)], [false, false]);
});

test('发言时有狼人自爆，还有别的狼：天黑前翻牌出局', () => {
  const t = hurt().toSpeech().do(boom(W1));
  assert.deepEqual([t.alive(MASKED), shown(t, MASKED)], [true, false]);
  while (t.kind !== 'night') t.next();
  assert.deepEqual([t.alive(MASKED), t.last('revealed')!.role], [false, 'maskedMan']);
});

test('最后一神中刀：照常发言，发完言狼人才赢', () => {
  const t = hurt(others).toSpeech();
  assert.equal(t.s.winner, null);
  t.next();
  assert.deepEqual([t.kind, t.s.winner, shown(t, MASKED)], ['ended', 'wolf', true]);
});

test('最后一神和最后一狼同一晚出局：好人赢', () => {
  // 盗宝大师是最后一狼，带刀
  const t = villagerCard(new Table('treasure', { dead: [...others, W1, W2, KING], rules }));
  t.to('wolves').do({ type: 'knife', seat: THIEF, target: MASKED });
  // 没有别的神能伤到他，直接记一次中毒
  t.s.night.attacks.push({ cause: 'poison', target: THIEF, aimed: THIEF, by: [] });
  t.dawn();
  while (t.kind !== 'ended') t.next();
  assert.deepEqual([t.s.winner, t.alive(MASKED), shown(t, MASKED)], ['good', true, false]);
});

test('最后一神负伤，还在发言时最后一狼自爆：好人赢，不再公布他出局', () => {
  const t = hurt([...others, W2, KING, THIEF]);
  t.toSpeech().do(boom(W1));
  assert.deepEqual([t.kind, t.s.winner, t.alive(MASKED), shown(t, MASKED)], ['ended', 'good', true, false]);
  assert.equal(t.last('woundedLeaves'), undefined);
});

test('警长竞选时最后一狼自爆，最后一神还没出局：好人赢', () => {
  const t = hurt([...others, W2, KING, THIEF]).dawn();
  assert.equal(t.kind, 'signup');
  t.do(boom(W1));
  assert.deepEqual([t.kind, t.s.winner, t.alive(MASKED)], ['ended', 'good', true]);
});

for (const [name, seat, type] of [['猎人', HUNTER, 'shoot'], ['狼王', KING, 'shoot']] as const) {
  test(`同一晚出局的${name}可以带走负伤的蒙面人：直接出局，不翻牌`, () => {
    const t = villagerCard(new Table('treasure', { rules, dead: seat === KING ? [W1, W2] : [] }));
    // 中刀和中毒各一个，谁被毒谁不能发动，所以带人的那个中刀
    t.knife(seat).to('poisoner').do(poison(MASKED)).dawn().next();
    assert.equal(t.kind, 'skills');
    assert.deepEqual(t.last('nightDeaths')!.seats, [seat]);
    t.do({ type, seat, target: MASKED });
    assert.deepEqual([t.alive(MASKED), t.causes(MASKED), shown(t, MASKED)], [false, ['shot'], false]);
    while (t.kind !== 'exileVote') t.next();
    assert.deepEqual([shown(t, MASKED), t.last('woundedLeaves')], [false, undefined]);
  });
}

for (const stage of ['signup', 'campaign'] as const) {
  test(`警长竞选（${stage}）有狼人自爆：和昨夜死讯一起公布，不翻牌`, () => {
    const t = hurt().to('poisoner').do(poison(V1)).dawn();
    if (stage === 'campaign') t.signup(MASKED, V1, MIRROR);
    assert.equal(t.kind, stage);
    t.do(boom(W1));
    assert.deepEqual(t.last('nightDeaths')!.seats, [MASKED, V1]);
    assert.deepEqual([t.alive(MASKED), t.s.players[MASKED - 1]!.left?.night, shown(t, MASKED)], [false, true, false]);
    while (t.kind !== 'night') t.next();
    assert.equal(t.last('woundedLeaves'), undefined);
  });
}

test('盗宝大师选了蒙面人，发完言翻出来的是蒙面人', () => {
  const t = new Table('treasure').assign(MASKED, 'dreamer');
  t.s.buried = ['maskedMan', 'villager', 'wolf'];
  t.to('treasureMaster').do({ type: 'pickCard', seat: THIEF, choice: 'maskedMan' }).to('poisoner').do(poison(THIEF)).toSpeech().next();
  assert.deepEqual([t.alive(THIEF), t.last('revealed')!.role], [false, 'maskedMan']);
});
