import { expect, it } from 'vitest';
import { customId } from '../shared/boards.ts';
import { addMember } from '../worker/room-state.ts';
import { act, Table } from './table.ts';

function until(t: Table, kind: string) {
  for (let i = 0; i < 120; i++) {
    if (t.stage.kind === kind) return;
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
  throw Error('Did not reach ' + kind);
}

const cases = [
  [customId({ eclipseConsort: 1, wolf: 3, witch: 1, seer: 1, villager: 6 }), 'eclipseConsort', 'eclipse'],
  [customId({ awakenedGuard: 1, wolf: 3, witch: 1, seer: 1, villager: 6 }), 'awakenedGuard', 'guard'],
  ['detective', 'phantomKing', 'cloak'], ['treasure', 'poisoner', 'poison'],
  ['gargoyle', 'gargoyle', 'check'], ['mirror', 'mirror', 'check'],
  ['wolfKing', 'guard', 'guard'], ['beauty', 'wolfBeauty', 'charm'],
  ['nightmare', 'nightmare', 'fear'], ['dreamer', 'dreamer', 'dream'],
  ['mechArmor', 'crow', 'curse'], ['magician', 'magician', 'swap'],
  ['treasure', 'treasureMaster', 'pickCard'], ['classic', 'witch', 'poison'],
  ['mirror', 'hiddenWolf', 'mimic'], ['mechArmor', 'armorWolf', 'mimic'],
] as const;

for (const [board, role, skill] of cases) {
  it(`${role} keeps last night's ${skill} on a replacement phone and after a vote rollback`, () => {
    const t = Table.start(board, board === 'mechArmor' ? 15 : 12, 7);
    t.do('t1', { type: 'nightfall' });
    t.waitFor(role);
    const owner = t.who(role);
    const seat = t.seat(owner);
    const villagers = t.tokens.filter((x) => t.roleOf(x) === 'villager').map((x) => t.seat(x));
    const targets = villagers.slice(0, skill === 'swap' ? 2 : skill === 'pickCard' || skill === 'cloak' ? 0 : 1);
    t.do(owner, { type: 'move', skill, targets, ...(skill === 'pickCard' && { choice: 'villager' }) });
    until(t, 'exileVote');
    const past = t.view(owner).game!.me!.past;
    expect(past).toContainEqual(expect.objectContaining({ kind: 'skill', night: 1, skill, targets }));
    t.s = addMember(t.s, 'new', 'player', '替换', 'a2');
    t.do('new', { type: 'claim', seat });
    const claim = t.s.members.new!.claim!.id;
    for (const voter of t.tokens.filter((x) => x !== owner)) {
      if (!t.s.members.new!.claim) break;
      t.s = act(t.s, voter, { type: 'answerClaim', claim, ok: true }, t.now);
    }
    expect(() => t.view(owner)).toThrow('signedOut');
    expect(t.view('new').game!.me!.past).toEqual(past);
    const host = owner === 't1' ? 'new' : 't1';
    t.wait();
    t.do(host, { type: 'goBack' });
    expect(t.view('new').game!.me!.past).toEqual(past);
    until(t, 'night');
    for (let i = 0; i < 60; i++) {
      const s = t.stage;
      if (s.kind === 'night' && s.part === 'act' && s.step === role) break;
      t.wait();
    }
    expect(t.stage).toMatchObject({ night: 2, step: role, part: 'act' });
    const turn = t.turn('new');
    const next = turn?.skills.find((k) => k.skill === skill);
    if (skill === 'pickCard') expect(next?.choices).toEqual(expect.arrayContaining(['wolf']));
    if (skill === 'pickCard') expect(next!.choices).not.toContain('villager');
    else if (skill === 'dream') expect(turn?.dreamt).toBe(targets[0]);
    else if (skill === 'poison' || skill === 'mimic' || skill === 'cloak') expect(next).toBeUndefined();
    else for (const target of targets) expect(next!.seats).not.toContain(target);
  });
}
