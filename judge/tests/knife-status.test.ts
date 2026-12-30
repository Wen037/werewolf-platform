import { expect, it } from 'vitest';
import { customId, findBoard } from '../shared/boards.ts';
import { Table } from './table.ts';

const begin = (board: string) => {
  const t = Table.start(board, findBoard(board)!.players, 3);
  t.do('t1', { type: 'nightfall' });
  return t;
};
const knife = (t: Table, x: string) => t.view(x).game!.me!.knife;
/** Who is told anything, and what. */
const told = (t: Table) => Object.fromEntries(t.tokens.flatMap((x) => (knife(t, x) === null ? [] : [[x, knife(t, x)]])));
const goOn = (t: Table) => (t.s.game!.endsAt === null ? t.do('t1', { type: 'next' }) : t.wait());
const until = (t: Table, kind: string) => {
  for (let i = 0; t.stage.kind !== kind; i++) {
    if (i > 200) throw new Error(`never came to ${kind}`);
    goOn(t);
  }
};
const quiet = (t: Table) => {
  while (t.stage.kind !== 'night') {
    expect(told(t)).toEqual({});
    goOn(t);
  }
};
/** The day goes by with this player voted out, and nobody hears of a knife before it is night. */
const exile = (t: Table, target: string) => {
  until(t, 'exileVote');
  const { voters } = t.stage as unknown as { voters: number[] };
  for (const x of t.tokens) if (voters.includes(t.seat(x))) t.do(x, { type: 'vote', target: t.seat(target) });
  goOn(t);
  quiet(t);
};

it('from the second night on, tells the Hidden Wolf and the Armor Wolf on their own turn whether they hold the knife', () => {
  const t = begin('mechArmor');
  const [hidden, armor] = [t.who('hiddenWolf'), t.who('armorWolf')];
  const pack = t.tokens.filter((x) => t.roleOf(x) === 'wolf');
  while (t.stage.kind === 'night') {
    expect(told(t)).toEqual({});
    t.wait();
  }
  exile(t, pack[0]!);
  t.waitFor('hiddenWolf');
  expect(told(t)).toEqual({ [hidden]: false });
  t.waitFor('armorWolf');
  expect(told(t)).toEqual({ [hidden]: false, [armor]: false });
  expect(JSON.stringify(t.view('screen'))).not.toContain('"knife"');
  exile(t, pack[1]!);
  exile(t, pack[2]!);
  // The Hidden Wolf comes first, and the Armor Wolf only after him.
  t.waitFor('wolves');
  expect(told(t)).toEqual({ [hidden]: true, [armor]: false });
  expect([t.turn(hidden)?.skills[0]?.skill, t.turn(armor)]).toEqual(['knife', null]);
  exile(t, hidden);
  t.waitFor('wolves');
  expect(told(t)).toEqual({ [armor]: true });
  expect(t.turn(armor)?.skills[0]?.skill).toBe('knife');
});

it.each([['gargoyle', 'gargoyle'], ['dance', 'masker'], ['mirror', 'hiddenWolf']])('tells the lone wolf of the board %s', (board, role) => {
  const t = begin(board);
  until(t, 'signup');
  until(t, 'night');
  t.waitFor(role);
  expect(told(t)).toEqual({ [t.who(role)]: false });
});

it('tells the Raven Claw from nightfall whether to wake with the pack', () => {
  const t = begin(customId({ wolf: 3, ravenClaw: 1, seer: 1, witch: 1, villager: 6 }));
  const raven = t.who('ravenClaw');
  const pack = t.tokens.filter((x) => t.roleOf(x) === 'wolf');
  exile(t, pack[0]!);
  expect(told(t)).toEqual({ [raven]: false });
  exile(t, pack[1]!);
  expect(told(t)).toEqual({ [raven]: true });
  t.waitFor('wolves');
  expect(t.turn(raven)?.teammates).toContain(t.seat(raven));
});

it('tells a player who was turned from the second nightfall on, even one whose own turn is after the Werewolves', () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 12; seed++) {
    const t = Table.start('awakenedGargoyle', 12, seed);
    t.do('t1', { type: 'nightfall' });
    while (t.stage.kind === 'night') {
      expect(told(t)).toEqual({});
      t.wait();
    }
    const turned = t.tokens.find((x) => t.view(x).game!.me!.turned)!;
    seen.add(t.roleOf(turned));
    quiet(t);
    t.waitFor('wolves');
    expect(told(t), t.roleOf(turned)).toEqual({ [turned]: false });
  }
  expect(seen.size).toBeGreaterThan(2);
});

it('tells nobody on a board where the lone wolves kill with the pack', () => {
  const t = begin(customId({ wolf: 2, gargoyle: 1, seer: 1, witch: 1, villager: 5 }, 'guess'));
  for (let i = 0; i < 60 && t.s.game!.state.winner === null; i++) {
    expect(told(t)).toEqual({});
    goOn(t);
  }
});
