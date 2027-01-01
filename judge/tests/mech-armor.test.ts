import { describe, expect, it } from 'vitest';
import { boardProblem, customId, findBoard } from '../shared/boards.ts';
import { renamed } from '../worker/renamed.ts';
import { migrate } from '../worker/room-state.ts';
import { Table } from './table.ts';

const begin = () => {
  const t = Table.start('mechArmor', 15, 3);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  return t;
};

it('calls the Hidden Wolf before the Armor Wolf, and tells each what they learned and nobody else', () => {
  const t = begin();
  const [hidden, armor, crow] = [t.who('hiddenWolf'), t.who('armorWolf'), t.who('crow')];
  t.waitFor('hiddenWolf');
  expect(t.turn(armor)).toBeNull();
  t.do(hidden, { type: 'move', skill: 'mimic', targets: [t.seat(crow)] });
  t.waitFor('armorWolf');
  expect(t.turn(hidden)).toBeNull();
  t.do(armor, { type: 'move', skill: 'mimic', targets: [t.seat(hidden)] });
  for (const x of t.tokens) expect(t.view(x).game!.me!.mimic).toBe(x === hidden || x === armor ? 'crow' : null);
  expect(t.s.game!.state.players[t.seat(armor) - 1]!.disguise).toBe('crow');
});

it('a wolf who copies one that has learned nothing is told Werewolf, not Armor Wolf', () => {
  const t = begin();
  const [hidden, armor] = [t.who('hiddenWolf'), t.who('armorWolf')];
  t.waitFor('hiddenWolf');
  t.do(hidden, { type: 'move', skill: 'mimic', targets: [t.seat(armor)] });
  expect(t.s.game!.state.log.findLast((e) => e.type === 'mimic')).toMatchObject({ result: 'wolf' });
  expect(JSON.stringify(t.view(hidden).game!.me)).not.toContain('armorWolf');
});

describe('what was stored while the Hidden Wolf of this board was called mechWolf', () => {
  const old = <T>(x: T): T => JSON.parse(JSON.stringify(x).replaceAll('hiddenWolf', 'mechWolf'));

  it('a room goes on with its game', () => {
    const t = begin();
    t.waitFor('hiddenWolf');
    t.do(t.who('hiddenWolf'), { type: 'move', skill: 'mimic', targets: [t.seat(t.who('crow'))] });
    t.waitFor('armorWolf');
    const now = JSON.parse(JSON.stringify(t.s));
    expect(migrate(old(now))).toEqual(now);
    expect(migrate(t.s)).toBe(t.s);
  });

  it('a custom board becomes one with the Hidden Wolf, for as many players', () => {
    const rest = { seer: 1, villager: 5 };
    for (const mode of ['usual', 'guess'] as const) {
      const id = customId({ ...rest, wolf: 2, hiddenWolf: 1, armorWolf: 1 }, mode);
      expect(renamed(old(id))).toBe(id);
      for (const wolf of [2, 0]) {
        const both = customId({ ...rest, wolf, wolfKing: 1, hiddenWolf: 1 }, mode).replace('hiddenWolf1', 'hiddenWolf1-mechWolf1');
        const board = findBoard(renamed(both))!;
        expect(board.roles).toEqual({ ...rest, wolf: wolf + 1, wolfKing: 1, hiddenWolf: 1 });
        expect(boardProblem(board)).toBeNull();
      }
    }
  });

  it('a game with both cannot go on, but the people keep their seats', () => {
    const { s } = begin();
    const saved = { ...s, board: 'custom:wolf2-hiddenWolf1-mechWolf1-seer1-villager5' };
    expect(migrate(saved)).toEqual({ ...s, board: 'custom:wolf3-hiddenWolf1-seer1-villager5', game: null });
  });
});

describe('a wolf who learned from a Werewolf and now kills alone', () => {
  /** Night 2, with everyone who has to leave first already gone. */
  const armed = (role: 'hiddenWolf' | 'armorWolf') => {
    const t = begin();
    const lone = t.who(role);
    t.waitFor(role);
    t.do(lone, { type: 'move', skill: 'mimic', targets: [t.seat(t.who('wolf'))] });
    while (t.stage.kind === 'night') t.wait();
    const gone = role === 'armorWolf' ? ['wolf', 'hiddenWolf'] : ['wolf'];
    for (const p of t.s.game!.state.players) if (gone.includes(p.role)) Object.assign(p, { alive: false, out: true });
    const night = () => t.stage.kind === 'night';
    for (let i = 0; !night(); i++) {
      if (i > 200) throw new Error('never came to the night');
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    t.waitFor(role);
    return { t, lone, prey: t.tokens.filter((x) => t.roleOf(x) === 'villager').map(t.seat) };
  };

  it.each(['hiddenWolf', 'armorWolf'] as const)('%s: uses the extra kill on their own turn, and still kills with the Werewolves', (role) => {
    const { t, lone, prey } = armed(role);
    expect(t.turn(lone)!.skills.map((k) => k.skill)).toEqual(['extraKnife']);
    expect(t.turn(lone)!.unsure).toBeUndefined();
    expect(t.view(lone).game!.me!.knife).toBe(true);
    t.do(lone, { type: 'move', skill: 'extraKnife', targets: [prey[0]!] });
    expect(t.turn(lone)!.used).toEqual([{ skill: 'extraKnife', targets: [prey[0]] }]);
    t.waitFor('wolves');
    expect(t.turn(lone)!.skills.map((k) => k.skill)).toEqual(['knife']);
    t.do(lone, { type: 'choose', skill: 'knife', targets: [prey[1]!] });
    t.do(lone, { type: 'confirmKill' });
    expect(t.turn(lone)!.kill).toEqual([prey[1]]);
    t.waitFor('witch');
    expect(t.turn(t.who('witch'))!.knives).toEqual(prey.slice(0, 2).toSorted((a, b) => a - b));
  });

  it('can save it for a later night', () => {
    const { t, lone } = armed('hiddenWolf');
    t.waitFor('wolves');
    expect(t.turn(lone)!.skills.map((k) => k.skill)).toEqual(['knife']);
    expect(t.s.game!.state.players[t.seat(lone) - 1]!.usage.extraKnife).toBeUndefined();
  });
});

it('learns from the Witch, plays through the vote and spends one poison the next night', () => {
  const t = begin();
  const hidden = t.who('hiddenWolf');
  const witch = t.who('witch');
  const prey = t.seat(t.who('villager'));
  const until = (reached: () => boolean) => {
    for (let i = 0; i < 150; i++) {
      if (reached()) return;
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    throw Error('Unexpected stage: ' + t.stage.kind);
  };
  const night = (n: number) => t.stage.kind === 'night' && t.stage.night === n;
  t.waitFor('hiddenWolf');
  t.do(hidden, { type: 'move', skill: 'mimic', targets: [t.seat(witch)] });
  expect(t.view(hidden).game!.me!.mimic).toBe('witch');
  expect(t.turn(hidden)!.skills.map((k) => k.skill)).not.toContain('poison');

  until(() => t.stage.kind === 'speech');
  until(() => t.stage.kind === 'exileVote');
  t.do(hidden, { type: 'vote', target: null });
  until(() => night(2));
  t.waitFor('hiddenWolf');
  expect(t.stage).toMatchObject({ night: 2 });
  expect(t.turn(hidden)!.skills.map((k) => k.skill)).toEqual(['poison']);
  const others = () => [...t.tokens, 'screen'].filter((x) => x !== hidden).map((x) => t.view(x));
  const before = others();
  t.do(hidden, { type: 'choose', skill: 'poison', targets: [prey] });
  t.do(hidden, { type: 'move', skill: 'poison', targets: [prey] });
  expect(others()).toEqual(before);

  until(() => t.stage.kind === 'news' && t.stage.events.some((e) => e.type === 'nightDeaths'));
  expect(t.stage).toMatchObject({ kind: 'news', events: expect.arrayContaining([{ type: 'nightDeaths', seats: [prey] }]) });
  expect(t.view('screen').game!.seats[prey - 1]!.out).toBe('night');
  until(() => night(3));
  t.waitFor('hiddenWolf');
  expect(t.stage).toMatchObject({ night: 3, part: 'act', step: 'hiddenWolf' });
  expect(t.turn(hidden)!.skills.map((k) => k.skill)).not.toContain('poison');
});
