// 盗宝大师板：三张底牌、每晚换身份、蒙面人晚一步出局、第一夜没有刀
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOARDS, engine, newGame, score, type RoleName } from './api.ts';
import { SEATS, Table } from './helpers.ts';

const [PSYCHIC, POISONER, MASKED, HUNTER, V1, V2, , , W1, W2, KING, THIEF] = Array.from({ length: 12 }, (_, i) => i + 1);
const pick = (choice: string) => ({ type: 'pickCard', seat: THIEF, choice });
const check = (seat: number, target: number) => ({ type: 'check', seat, target });
const poison = (seat: number, target: number) => ({ type: 'poison', seat, target });
/** 埋下的神是 god：场上原本是他的座位，换成摄梦人 */
const table = (god: RoleName = 'dreamer', dead: number[] = []) => {
  const t = new Table('treasure', { dead });
  if (god !== 'dreamer') {
    t.assign(SEATS.treasure.indexOf(god) + 1, 'dreamer');
    t.s.buried = [god, 'villager', 'wolf'];
  }
  return t;
};
const nextNight = (t: Table) => {
  t.toSpeech();
  while (t.kind !== 'night') t.next();
  return t;
};
const exile = (t: Table, target: number) => {
  while (t.kind !== 'exileVote') t.next();
  const { voters } = t.s.phase as { voters: number[] };
  return t.votes({ [target]: voters });
};

test('发牌：扣下一神、一民、一小狼，场上永远是四神、四民、两小狼、狼王和盗宝大师', () => {
  const buried = new Set<string>();
  for (let seed = 0; seed < 60; seed++) {
    const s = newGame({ board: 'treasure', seed });
    const count = (role: string) => s.players.filter((p) => p.role === role).length;
    assert.deepEqual([s.players.length, count('villager'), count('wolf'), count('wolfKing'), count('treasureMaster')], [12, 4, 2, 1, 1]);
    assert.deepEqual(s.buried!.slice(1), ['villager', 'wolf']);
    assert.equal(count(s.buried![0]), 0);
    buried.add(s.buried![0]);
    // 扣下的神也照样叫，听不出他不在
    assert.deepEqual([...s.steps].sort(), ['dreamer', 'poisoner', 'psychic', 'treasureMaster', 'wolves']);
    assert.ok(s.steps.indexOf('treasureMaster') < s.steps.indexOf('wolves'));
    assert.ok(s.steps.indexOf('treasureMaster') < s.steps.indexOf('psychic'));
  }
  assert.equal(buried.size, 5);
});

test('没有底牌的板子不能放盗宝大师', () => {
  assert.deepEqual(engine.boardProblems(BOARDS.treasure), []);
  assert.deepEqual(engine.boardProblems({ roles: SEATS.treasure }), [{ code: 'badBuries' }]);
});

test('不能连续两晚选同一张，隔一晚可以；不选就随机', () => {
  const t = table().to('treasureMaster').do(pick('wolf'));
  nextNight(t).to('treasureMaster').rejects(pick('wolf'), 'badChoice').rejects(pick('seer'), 'badChoice').do(pick('villager'));
  nextNight(t).to('treasureMaster').do(pick('wolf'));
  nextNight(t).to('treasureMaster').next();
  const last = t.s.log.findLast((e) => e.type === 'pickCard')!;
  assert.ok(['villager', 'dreamer'].includes(last.choice as string));
});

test('没选时随机到摄梦人，梦游的人也马上随机', () => {
  const picked = new Set<string>();
  for (let seed = 0; seed < 20; seed++) {
    const t = new Table('treasure', { seed }).to('treasureMaster').next();
    const card = t.s.log.find((e) => e.type === 'pickCard')!.choice as string;
    picked.add(card);
    assert.equal(t.s.log.some((e) => e.type === 'dream'), card === 'dreamer');
  }
  assert.equal(picked.size, 3);
});

test('通灵师查到的是当晚的牌，可以连续两晚查同一人', () => {
  const t = table().to('treasureMaster').do(pick('villager')).to('psychic').do(check(PSYCHIC, THIEF));
  assert.equal(t.s.log.findLast((e) => e.type === 'check')!.result, 'villager');
  nextNight(t).to('treasureMaster').do(pick('dreamer')).to('psychic').do(check(PSYCHIC, THIEF));
  assert.equal(t.s.log.findLast((e) => e.type === 'check')!.result, 'dreamer');
  assert.equal(nextNight(t).to('psychic').do(check(PSYCHIC, KING)).s.log.findLast((e) => e.type === 'check')!.result, 'wolfKing');
});

test('神职牌当晚就有技能，换了牌就没有；毒药一局一瓶', () => {
  const t = table('poisoner').to('treasureMaster').rejects(poison(THIEF, V1), 'noSkill').do(pick('poisoner')).do(poison(THIEF, V1)).dawn();
  assert.equal(t.alive(V1), false);
  nextNight(t).to('treasureMaster').do(pick('villager')).rejects(poison(THIEF, V2), 'noSkill');
  nextNight(t).to('treasureMaster').do(pick('poisoner')).rejects(poison(THIEF, V2), 'potionUsed');

  const psychic = table('psychic').to('treasureMaster').do(pick('psychic')).do(check(THIEF, HUNTER));
  assert.equal(psychic.s.log.findLast((e) => e.type === 'check')!.result, 'hunter');
});

test('选了猎人，当天被放逐可以开枪；没选就不能', () => {
  const shot = exile(table('hunter').to('treasureMaster').do(pick('hunter')), THIEF);
  assert.deepEqual(engine.exitStatus(shot.s, THIEF)?.skills, ['shoot']);
  assert.equal(shot.do({ type: 'shoot', seat: THIEF, target: V1 }).alive(V1), false);
  assert.equal(engine.exitStatus(exile(table('hunter').to('treasureMaster').do(pick('wolf')), THIEF).s, THIEF), null);
});

test('第一夜狼队只见面，不能刀；第二夜起可以', () => {
  const t = table().to('wolves');
  assert.deepEqual([t.info(W1)!.teammates, t.info(W1)!.early, t.info(W1)!.sealed], [[W1, W2, KING], true, undefined]);
  t.rejects({ type: 'wolfVote', seat: W1, target: V1 }, 'noKnifeYet').dawn();
  assert.equal(t.alive(V1), true);
  assert.equal(t.info(THIEF), null);
  assert.equal(nextNight(t).knife(V1).dawn().alive(V1), false);
  const rule = new Table('treasure', { rules: { firstKnife: true } }).knife(V1).dawn();
  assert.equal(rule.alive(V1), false);
});

test('蒙面人夜里中刀或中毒：天亮是平安夜，发完言才出局，不投票', () => {
  const night2 = nextNight(table()).to('treasureMaster').do(pick('wolf'));
  for (const t of [night2.knife(MASKED), table().to('poisoner').do(poison(POISONER, MASKED))]) {
    t.toSpeech();
    assert.deepEqual([t.alive(MASKED), t.last('nightDeaths')!.seats], [true, []]);
    t.next();
    assert.deepEqual([t.alive(MASKED), t.last('woundedLeaves')!.seat, t.kind], [false, MASKED, 'skills']);
    t.next();
    assert.equal(t.kind, 'exileVote');
    assert.ok(!(t.s.phase as { voters: number[] }).voters.includes(MASKED));
  }
});

test('毒师毒到蒙面人，照样算他让好人出局', () => {
  const t = table().to('poisoner').do(poison(POISONER, MASKED)).toSpeech().next();
  assert.ok(t.s.deeds.some((d) => d.by === POISONER && d.kind === 'out' && d.target === MASKED && d.cause === 'poison'));
});

test('白天被狼人自爆打断，受伤的蒙面人在入夜前出局', () => {
  const t = table().to('poisoner').do(poison(POISONER, MASKED)).toSpeech().do({ type: 'selfDestruct', seat: W1 });
  while (t.kind !== 'night') t.next();
  assert.equal(t.alive(MASKED), false);
});

test('蒙面人被放逐，当场出局', () => {
  assert.equal(exile(table(), MASKED).alive(MASKED), false);
});

test('盗宝大师选了蒙面人，夜里中毒也晚一步出局；没选就当晚出局', () => {
  const run = (card: string) => table('maskedMan').to('treasureMaster').do(pick(card)).to('poisoner').do(poison(POISONER, THIEF)).toSpeech();
  const masked = run('maskedMan');
  assert.equal(masked.alive(THIEF), true);
  assert.equal(masked.next().alive(THIEF), false);
  assert.equal(run('villager').alive(THIEF), false);
});

test('狼队都出局后盗宝大师带刀，选什么牌都能刀', () => {
  const t = nextNight(table('dreamer', [W1, W2, KING]).to('treasureMaster').do(pick('wolf'))).to('treasureMaster').do(pick('villager')).to('wolves');
  assert.equal(t.do({ type: 'knife', seat: THIEF, target: V1 }).dawn().alive(V1), false);
});

test('最后一狼选了蒙面人：被放逐不出局，下一夜多一刀，再下一夜没有', () => {
  // 3 号座位是摄梦人，先出局，免得随机梦游带走人
  let t = exile(nextNight(table('maskedMan', [W1, W2, KING, MASKED]).to('treasureMaster').do(pick('wolf'))).to('treasureMaster').do(pick('maskedMan')), THIEF);
  while (t.kind !== 'night') t.next();
  assert.deepEqual([t.alive(THIEF), t.s.winner], [true, null]);
  t.to('treasureMaster').do(pick('villager')).to('wolves').do({ type: 'knife', seat: THIEF, target: V1 }).do({ type: 'extraKnife', seat: THIEF, target: PSYCHIC }).dawn();
  assert.deepEqual([t.alive(V1), t.alive(PSYCHIC)], [false, false]);
  nextNight(t).to('treasureMaster').do(pick('maskedMan')).to('wolves').rejects({ type: 'extraKnife', seat: THIEF, target: V2 }, 'noSkill');
  // 又扛住一次，又多一刀
  t = exile(t, THIEF);
  while (t.kind !== 'night') t.next();
  t.to('wolves').do({ type: 'extraKnife', seat: THIEF, target: V2 });
});

test('还有别的狼，或者当晚没选蒙面人，被放逐就出局', () => {
  assert.equal(exile(table('maskedMan', [W1, W2]).to('treasureMaster').do(pick('maskedMan')), THIEF).alive(THIEF), false);
  const last = exile(table('maskedMan', [W1, W2, KING]).to('treasureMaster').do(pick('wolf')), THIEF);
  assert.deepEqual([last.alive(THIEF), last.s.winner], [false, 'good']);
  assert.ok(score(last.s).length === 12);
});
