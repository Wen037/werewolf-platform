import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, engine, nightInfo, type RoleName } from './api.ts';
import { Play } from './play.ts';

const v = 'villager';
// Each list follows the role notes on the mimic's card. Keep the expectations independent of role definitions.
const gifts: Partial<Record<RoleName, string[]>> = {
  witch: ['poison'], poisoner: ['poison'], guard: ['guardAll'], hunter: ['shoot'], mirror: ['checkRole'],
  seer: ['checkCamp'], lampSeer: ['falseCheckCamp'], dreamer: ['dream'], gravekeeper: ['seeExiled'],
  knight: ['duel'], detective: ['investigate', 'accuse'], dog: ['hound'], dancer: ['dance'], magician: ['swap'],
  witcher: ['hunt'], pureLady: ['purge'], awakenedGuard: ['ward', 'wardByDay'], foxKit: ['bewitch'],
  pufferfish: ['sting'], idiot: ['flip'], whiteCat: ['extraLife'], bear: ['roar'], sequencePrince: ['rewind'],
  alchemist: ['mist', 'revive'], scapegoat: ['standIn'], crow: ['curse'], maskedMan: ['wounded'],
  wolf: ['extraKnife'], wolfKing: ['extraKnife', 'shoot'], whiteWolfKing: ['boomTake'],
  awakenedWhiteWolfKing: ['induce'], wolfWitch: ['hex'], eclipseConsort: ['eclipse'], wolfBeauty: ['charm'],
  phantomKing: ['cloak'], bloodMoon: ['bloodMoon', 'lastStand'], nightmare: ['fear'], gargoyle: ['checkRole'],
  ravenClaw: ['ravenClaw'], masker: ['peek', 'mask'], curseFox: ['divined'],
  villager: [], lonelyGirl: [], alpaca: [], awakenedGargoyle: [],
};

for (const [seat, step] of [[8, 'hiddenWolf'], [9, 'armorWolf']] as const) {
  for (const role of Object.keys(gifts) as RoleName[]) test(`${step} learns ${role} once and shows that identity to the Psychic`, () => {
    const t = new Play([role, 'mirror', v, v, v, v, 'wolf', 'hiddenWolf', 'armorWolf', 'witch']);
    t.to(step).do({ type: 'mimic', seat, target: 1 });
    assert.equal(t.s.log.findLast((e) => e.type === 'mimic')!.result, role);
    const player = t.s.players[seat - 1]!;
    assert.equal(player.role, step);
    assert.deepEqual(player.granted.map((x) => x.skill).sort(), [...gifts[role]!].sort());
    assert.equal(nightInfo(t.s, seat)?.canMimic, false);
    t.to('mirror').do({ type: 'check', seat: 2, target: seat });
    assert.equal(t.s.log.findLast((e) => e.type === 'check')!.result, role);
    t.night(2, step);
    t.rejects({ type: 'mimic', seat, target: 3 }, 'mimicUsed');
  });
}

for (const [role, skill] of [['guard', 'guard'], ['crow', 'curse'], ['wolfBeauty', 'charm'], ['nightmare', 'fear'], ['eclipseConsort', 'eclipse']] as const) {
  for (const gap of [1, 2]) test(`${role}: a target is available after ${gap} skipped nights`, () => {
    const t = new Play([role, 'witch', v, v, v, v, 'wolf', 'wolf']);
    const action = { type: skill, seat: 1, target: 4 };
    t.to(role).do(action);
    if (role === 'crow') t.day().vote(8);
    t.night(2, role).rejects(action, 'sameTargetTwice');
    t.night(gap + 2, role).do(action);
  });
}

for (const role of Object.keys(gifts) as RoleName[]) {
  if (content.roles[role].camp === 'good') test(`转化 ${role}：首夜查好人，第二夜查狼人`, () => {
    const t = new Play([role, 'seer', v, v, v, v, 'wolf', 'awakenedGargoyle', 'witch', 'wolf']);
    t.to('awakened').do({ type: 'convert', seat: 8, target: 1 });
    const check = (night: number) => {
      const turn = engine.myTurn(t.s, 2);
      t.night(night, turn === null ? 'seer' : 'seer' + turn.number).do({ type: 'check', seat: 2, target: 1 });
      return t.s.log.findLast((e) => e.type === 'check')!.result;
    };
    assert.equal(check(1), 'good');
    t.dawn();
    assert.equal(engine.turnedTo(t.s, 1), 'wolf');
    assert.equal(check(2), 'wolf');
  });

  test(`混血儿崇拜 ${role}：不公开榜样，预言家查为好人`, () => {
    const t = new Play([role, 'seer', v, v, v, 'lonelyGirl', 'wolf', 'wolf', 'witch', v]);
    t.to('lonelyGirl').do({ type: 'worship', seat: 6, target: 1 });
    assert.equal(t.s.players[5]!.follows, 1);
    assert.equal(t.seen('worship').length, 0);
    const turn = engine.myTurn(t.s, 2);
    t.to(turn === null ? 'seer' : 'seer' + turn.number).do({ type: 'check', seat: 2, target: 6 });
    assert.equal(t.s.log.findLast((e) => e.type === 'check')!.result, 'good');
  });
}

// The two wolves do not share a mimic or a bottle of poison.
for (const first of [8, 9]) test(`seat ${first} learns on night one, the other wolf can still learn on night two`, () => {
  const t = new Play(['witch', 'seer', v, v, v, v, 'wolf', 'hiddenWolf', 'armorWolf', 'hunter']);
  const second = 17 - first;
  const at = (seat: number) => seat === 8 ? 'hiddenWolf' : 'armorWolf';
  const learn = (seat: number) => ({ type: 'mimic' as const, seat, target: 1 });
  const poison = (seat: number, target: number) => ({ type: 'poison' as const, seat, target });
  t.to(at(first)).do(learn(first)).rejects(poison(first, 3), 'noSkill');
  for (const seat of [8, 9]) {
    t.night(2, at(seat));
    if (seat === first) {
      t.rejects({ ...learn(first), target: 2 }, 'mimicUsed').do(poison(first, 3));
    } else {
      t.do(learn(second)).rejects(poison(second, 4), 'noSkill');
    }
  }
  assert.equal(t.dawn().s.players[2]!.alive, false);
  for (const seat of [8, 9]) {
    t.night(3, at(seat)).rejects({ ...learn(seat), target: 2 }, 'mimicUsed');
    if (seat === first) t.rejects(poison(first, 5), 'potionUsed');
    else t.do(poison(second, 4));
  }
  assert.equal(t.dawn().s.players[3]!.alive, false);
  t.night(4, at(second));
  t.rejects(poison(second, 5), 'potionUsed');
});

// Check the action itself, including the night it is learned and the next night.
const copiedMoves: [RoleName, string, number[], string?][] = [
  ['seer', 'check', [7], 'wolf'], ['lampSeer', 'check', [7], 'good'],
  ['mirror', 'check', [10], 'witch'], ['gargoyle', 'check', [10], 'witch'],
  ['wolfWitch', 'check', [10], 'witch'], ['pureLady', 'check', [7], 'wolf'],
  ['guard', 'guard', [3]], ['awakenedGuard', 'guard', [3]], ['dreamer', 'dream', [3]],
  ['magician', 'swap', [3, 4]], ['dancer', 'dance', [3, 4, 7]], ['witcher', 'hunt', [7]],
  ['wolfBeauty', 'charm', [3]], ['phantomKing', 'cloak', []], ['nightmare', 'fear', [3]],
  ['eclipseConsort', 'eclipse', [3]], ['ravenClaw', 'ravenClaw', [3]], ['crow', 'curse', [3]],
  ['foxKit', 'bewitch', [7]], ['alchemist', 'mist', [3, 4, 5]], ['poisoner', 'poison', [3]],
  ['masker', 'peek', [3]], ['masker', 'mask', [3]],
];

for (const [seat, step] of [[8, 'hiddenWolf'], [9, 'armorWolf']] as const) {
  for (const [role, type, targets, result] of copiedMoves) test(`${step} can use ${role} ${type} only from the following night`, () => {
    const t = new Play([role, 'mirror', v, v, v, v, 'wolf', 'hiddenWolf', 'armorWolf', 'witch']);
    const move = targets.length > 1 ? { type, targets, seat } : { type, seat, target: targets[0] };
    t.to(step).do({ type: 'mimic', seat, target: 1 }).rejects(move, 'noSkill');
    t.night(2, step).do(move);
    const event = t.s.log.findLast((e) => e.type === type && e.by === seat);
    assert.ok(event);
    if (result) assert.equal(event.result, result);
    if (targets.length === 1) assert.equal(event.target, targets[0]);
    if (targets.length > 1) assert.deepEqual(event.targets, targets);
    if (['cloak', 'ravenClaw', 'bewitch', 'mist', 'poison'].includes(type)) {
      // Use living targets so a bad target cannot mask an exhausted skill.
      const retry = type === 'mist' ? { type, seat, targets: [2, 6, 7] } : type === 'cloak' ? move : { type, seat, target: 6 };
      t.night(3, step).rejects(retry, type === 'poison' ? 'potionUsed' : 'alreadyDone');
    }
  });
}

// Run an independent exile branch before moving on to the next night.
for (const [seat, step] of [[8, 'hiddenWolf'], [9, 'armorWolf']] as const) {
  for (const role of Object.keys(gifts) as RoleName[]) test(`${step} copied ${role}: shooting after an exile`, () => {
    const t = new Play([role, 'mirror', v, v, v, v, 'wolf', 'hiddenWolf', 'armorWolf', 'witch']);
    t.to(step).do({ type: 'mimic', seat, target: 1 }).day().vote(seat);
    const shoots = role === 'hunter' || role === 'wolfKing';
    assert.equal(engine.exitStatus(t.s, seat)?.skills.includes('shoot') ?? false, shoots);
    if (shoots) assert.equal(t.do({ type: 'shoot', seat, target: 3 }).alive(3), false);
  });
}

for (const role of ['wolfKing', 'hunter'] as const) {
  const start = () => new Play([role, 'witch', 'detective', 'hunter', v, v, 'wolf', 'wolf', 'witcher', 'wolfBeauty']);
  test(`${role} can shoot on a knife, a vote or a shot`, () => {
    const shot = start().knife(4).to('skills').do({ type: 'shoot', seat: 4, target: 1 });
    for (const t of [start().knife(1).to('skills'), start().day().vote(1), shot]) {
      assert.ok(engine.exitStatus(t.s, 1)?.skills.includes('shoot'));
      assert.equal(t.do({ type: 'shoot', seat: 1, target: 7 }).alive(7), false);
    }
  });
  test(`${role} cannot shoot after poison, charm or a detective verdict`, () => {
    const poison = start().to('witch').do({ type: 'poison', seat: 2, target: 1 }).to('skills');
    const charm = start().to('wolfBeauty').do({ type: 'charm', seat: 10, target: 1 }).day().vote(10);
    const verdict = start().day().do({ type: 'investigate', seat: 3 }).to('verdict').do({ type: 'accuse', seat: 3, target: 1 });
    for (const t of [poison, charm, verdict]) {
      assert.equal(t.alive(1), false);
      assert.ok(!engine.exitStatus(t.s, 1)?.skills.includes('shoot'));
    }
  });
}

test('the poisoner has no antidote and may save the single poison until a later night', () => {
  const t = new Play(['poisoner', 'seer', v, v, v, v, 'wolf', 'wolf']);
  t.knife(3).to('poisoner');
  assert.deepEqual(nightInfo(t.s, 1), { poison: true });
  t.rejects({ type: 'save', seat: 1, target: 3 }, 'noSkill');
  t.night(3, 'poisoner').do({ type: 'poison', seat: 1, target: 7 }).dawn();
  assert.equal(t.alive(7), false);
  t.night(4, 'poisoner').rejects({ type: 'poison', seat: 1, target: 5 }, 'potionUsed');
});

for (const role of ['witcher', 'masker', 'dancer'] as const) test(`poisoner cannot kill ${role} with poison`, () => {
  const t = new Play(['poisoner', role, 'seer', v, v, v, 'wolf', 'wolf']);
  t.to('poisoner').do({ type: 'poison', seat: 1, target: 2 }).dawn();
  assert.equal(t.alive(2), true);
});

for (const role of ['mirror', 'gargoyle'] as const) test(`${role} cannot inspect itself or revisit a target on a regular board`, () => {
  const t = new Play([role, 'witch', v, v, v, v, 'wolf', 'wolf']);
  const inspect = { type: 'check', seat: 1, target: 7 };
  t.to(role).rejects({ ...inspect, target: 1 }, 'notSelf').do(inspect);
  t.night(2, role).rejects(inspect, 'alreadyChecked');
});

test('the unarmed mimics cannot self-destruct and can copy each other in reverse order', () => {
  const t = new Play(['hiddenWolf', 'armorWolf', 'witch', 'seer', v, v, 'wolf', 'wolf']);
  t.to('armorWolf').do({ type: 'mimic', seat: 2, target: 3 }).day();
  for (const seat of [1, 2]) t.rejects({ type: 'selfDestruct', seat }, 'noSkill');
  t.night(2, 'hiddenWolf').do({ type: 'mimic', seat: 1, target: 2 });
  assert.equal(t.s.players[0]!.disguise, 'witch');
  t.night(3, 'hiddenWolf').do({ type: 'poison', seat: 1, target: 5 });
  assert.equal(t.dawn().alive(5), false);
});

test('a wolf can abstain, attack itself or another ordinary wolf', () => {
  const start = () => new Play(['wolf', 'wolf', 'witch', 'seer', v, v, v, v]);
  assert.deepEqual(start().to('wolves').next().dawn().s.unannounced, []);
  for (const target of [1, 2]) {
    const t = start().to('wolves').do({ type: 'wolfVote', seat: 1, target }).dawn();
    assert.deepEqual(t.causes(target), ['knife']);
  }
});

test('the wolf king cannot fire after a hunt', () => {
  const start = () => new Play(['wolfKing', 'nightmare', 'witcher', 'seer', v, v, 'wolf', 'wolf']);
  const hunted = start().night(2, 'witcher').do({ type: 'hunt', seat: 3, target: 1 }).to('skills');
  assert.equal(hunted.alive(1), false);
  assert.ok(!engine.exitStatus(hunted.s, 1)?.skills.includes('shoot'));
});

test('fear does not stop the choice of a model', () => {
  const t = new Play(['nightmare', 'lonelyGirl', 'witch', 'seer', v, v, 'wolf', 'wolf']);
  t.to('nightmare').do({ type: 'fear', seat: 1, target: 2 }).to('lonelyGirl').do({ type: 'worship', seat: 2, target: 3 });
  assert.equal(t.s.players[1]!.follows, 3);
});

test('a crow can curse itself or choose nobody', () => {
  const t = new Play(['crow', 'witch', 'seer', v, v, v, 'wolf', 'wolf']);
  t.to('crow').do({ type: 'curse', seat: 1, target: 1 }).day().vote(7);
  t.night(2, 'crow').next();
  assert.equal(t.s.log.filter((e) => e.type === 'curse').length, 1);
});

test('a lamp seer does not kill the fox by checking it', () => {
  const t = new Play(['lampSeer', 'witch', 'curseFox', 'seer', v, v, 'wolf', 'wolf']);
  const number = engine.myTurn(t.s, 1)!.number;
  t.to('seer' + number).do({ type: 'check', seat: 1, target: 3 }).dawn();
  assert.equal(t.alive(3), true);
});

test('an active mask can target its owner but not two nights in a row', () => {
  const t = new Play(['masker', 'dancer', 'witch', 'seer', v, v, 'wolf', 'wolf', v, v]);
  const mask = { type: 'mask', seat: 1, target: 1 };
  t.night(2, 'masker').do(mask).night(3, 'masker').rejects(mask, 'sameTargetTwice');
});

test('a seer sees the gargoyle as a wolf', () => {
  const t = new Play(['gargoyle', 'seer', 'witch', v, v, v, 'wolf', 'wolf']);
  t.to('seer').do({ type: 'check', seat: 2, target: 1 });
  assert.equal(t.s.log.findLast((e) => e.type === 'check')!.result, 'wolf');
});

for (const role of ['idiot', 'curseFox', 'maskedMan'] as const) test(`${role} does not survive a shot`, () => {
  const t = new Play([role, 'hunter', 'witch', 'seer', v, v, 'wolf', 'wolf']);
  t.knife(2).to('skills').do({ type: 'shoot', seat: 2, target: 1 });
  assert.equal(t.alive(1), false);
});

test('an idiot survives exile but not the knife, poison or a detective verdict', () => {
  const start = () => new Play(['idiot', 'witch', 'detective', 'seer', v, v, 'wolf', 'wolf']);
  assert.equal(start().day().vote(1).alive(1), true);
  assert.equal(start().knife(1).dawn().alive(1), false);
  assert.equal(start().to('witch').do({ type: 'poison', seat: 2, target: 1 }).dawn().alive(1), false);
  const verdict = start().day().do({ type: 'investigate', seat: 3 }).to('verdict');
  assert.equal(verdict.do({ type: 'accuse', seat: 3, target: 1 }).alive(1), false);
});

test('a fox can be poisoned or exiled', () => {
  const start = () => new Play(['curseFox', 'witch', 'seer', v, v, v, 'wolf', 'wolf']);
  assert.equal(start().day().vote(1).alive(1), false);
  assert.equal(start().to('witch').do({ type: 'poison', seat: 2, target: 1 }).dawn().alive(1), false);
});

test('a hunter taken by a white wolf king can still shoot', () => {
  const t = new Play(['hunter', 'witch', 'seer', v, v, v, 'wolf', 'whiteWolfKing']);
  t.day().do({ type: 'boomTake', seat: 8, target: 1 }).to('skills');
  assert.equal(t.do({ type: 'shoot', seat: 1, target: 4 }).alive(4), false);
});

test('a spent antidote hides the next victim', () => {
  const t = new Play(['witch', 'seer', 'hunter', v, v, v, 'wolf', 'wolf']);
  t.knife(4).to('witch').do({ type: 'save', seat: 1, target: 4 }).dawn();
  assert.equal(t.alive(4), true);
  t.night(2, 'wolves').knife(5).to('witch');
  assert.equal(nightInfo(t.s, 1)!.knives, null);
  t.rejects({ type: 'save', seat: 1, target: 5 }, 'potionUsed');
});

test('the guard and antidote cannot stop the death of a charmed hunter', () => {
  const start = () => new Play(['hunter', 'witch', 'guard', 'seer', v, v, 'wolf', 'wolfBeauty']);
  for (const guard of [true, false]) {
    const t = start().to('guard');
    if (guard) t.do({ type: 'guard', seat: 3, target: 1 });
    t.knife(1).to('wolfBeauty').do({ type: 'charm', seat: 8, target: 1 });
    if (!guard) t.to('witch').do({ type: 'save', seat: 2, target: 1 });
    assert.equal(t.day().vote(8).alive(1), false);
    assert.ok(t.causes(1).includes('lovesick'));
    assert.ok(!engine.exitStatus(t.s, 1)?.skills.includes('shoot'));
  }
});
