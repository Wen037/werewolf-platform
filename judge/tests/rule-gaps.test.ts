import { expect, it } from 'vitest';
import { customId, findBoard, nameOn, sheriffRuns } from '../shared/boards.ts';
import { idle } from '../worker/short-night.ts';
import { newRobot, vote } from '../worker/robot.ts';
import { seen, Table } from './table.ts';
import { viewFor } from '../worker/room-state.ts';

function play(counts: Record<string, number>) {
  const board = customId(counts);
  const t = Table.start(board, findBoard(board)!.players, 7);
  t.do('t1', { type: 'nightfall' });
  return t;
}

function until(t: Table, kind: string) {
  for (let i = 0; t.stage.kind !== kind; i++) {
    if (i > 150 || t.stage.kind === 'over') throw new Error('Could not reach ' + kind);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
}

function use(t: Table, token: string, skill: string, ...targets: string[]) {
  t.do(token, { type: 'move', skill, targets: targets.map(t.seat) });
}

function kill(t: Table, victim: string) {
  t.waitFor('wolves');
  for (const x of t.tokens) if (t.turn(x)?.votes) use(t, x, 'wolfVote', victim);
}

it.each([['wolfBeauty', 'charm'], ['lonelyGirl', 'worship']] as const)('%s keeps the choice private', (role, skill) => {
  const t = play({ wolf: 2, [role]: 1, witch: 1, seer: 1, villager: 5 });
  t.waitFor(role);
  const target = t.who('villager');
  const before = t.view(target).game;
  use(t, t.who(role), skill, target);
  expect(t.view(target).game).toEqual(before);
  expect(t.turn(t.who(role))!.used).toEqual([{ skill, targets: [t.seat(target)] }]);
});

it('does not tell the Fox Kit whether the target is a wolf', () => {
  const result = (role: string) => {
    const t = play({ wolf: 2, foxKit: 1, witch: 1, villager: 5 });
    t.waitFor('foxKit');
    const fox = t.who('foxKit');
    use(t, fox, 'bewitch', t.who(role));
    const { used, ...rest } = t.turn(fox)!;
    expect(used).toEqual([{ skill: 'bewitch', targets: [t.seat(t.who(role))] }]);
    return rest;
  };
  expect(result('wolf')).toEqual(result('villager'));
});

it('holds the news for a ten-second rescue and does not reveal the save', () => {
  const t = play({ wolf: 2, alchemist: 1, knight: 1, villager: 5 });
  const victim = t.who('villager');
  kill(t, victim);
  until(t, 'speech');
  const owner = t.who('alchemist');
  expect(t.view(owner).game!.me!.day!.knives).toEqual([t.seat(victim)]);
  until(t, 'rescue');
  expect(t.s.game!.endsAt! - t.now).toBe(4_000 + 10_000); // Voice prompt, then the rescue timer.
  const before = t.view(victim).game;
  use(t, owner, 'revive', victim);
  expect(t.view(victim).game).toEqual(before);
  t.wait();
  expect(t.stage).toMatchObject({ kind: 'news', events: [{ type: 'nightDeaths', seats: [] }] });
});

it('keeps the number chosen by the pack even when a swap moves the knife', () => {
  const t = play({ wolf: 2, magician: 1, seer: 1, villager: 5 });
  const a = t.who('villager'), b = t.who('seer');
  t.waitFor('magician');
  use(t, t.who('magician'), 'swap', a, b);
  kill(t, a);
  until(t, 'speech');
  const game = t.view(t.who('wolf')).game!;
  expect(game.me!.past.find(n => n.kind === 'pack')).toMatchObject({ target: t.seat(a) });
  expect(game.seats[t.seat(b) - 1]!.out).toBe('night');
  expect(game.seats[t.seat(a) - 1]!.out).toBeNull();
});

it('freezes a confirmed check and records a draft only on timeout', () => {
  for (const confirm of [true, false]) {
    const t = play({ wolf: 2, seer: 1, witch: 1, villager: 5 });
    t.waitFor('seer');
    const seer = t.who('seer'), target = t.seat(t.who('wolf'));
    const action = { skill: 'check', targets: [target] };
    t.do(seer, { type: confirm ? 'move' : 'choose', ...action });
    expect(t.turn(seer)!.checked ?? []).toEqual(confirm ? [{ seat: target, result: 'wolf' }] : []);
    if (confirm) expect(() => t.do(seer, { type: 'choose', skill: 'check', targets: [t.seat(t.who('witch'))] })).toThrow();
    t.wait();
    expect(t.view(seer).game!.me!.past).toContainEqual({ kind: 'skill', night: 1, ...action, result: 'wolf' });
  }
});

it('restarts the exit window without the other shooter’s draft', () => {
  const t = play({ wolfKing: 1, ravenClaw: 1, hunter: 1, seer: 1, villager: 5 });
  const hunter = t.who('hunter'), king = t.who('wolfKing');
  until(t, 'speech');
  until(t, 'night');
  kill(t, hunter);
  t.waitFor('ravenClaw');
  use(t, t.who('ravenClaw'), 'ravenClaw', king);
  until(t, 'exit');
  const target = t.seat(t.who('villager'));
  t.do(king, { type: 'choose', skill: 'shoot', targets: [target] });
  expect(t.view(king).game!.me!.day!.draft).toEqual({ skill: 'shoot', target });
  use(t, hunter, 'shoot', t.who('villager'));
  until(t, 'exit');
  const day = () => t.view(king).game!.me!.day!;
  expect(day().draft).toBeUndefined();
  expect(day().skills.map(s => s.skill)).toContain('shoot');
});

it('does not skip a hidden death but skips a publicly spent cloak', () => {
  const t = play({ wolf: 2, phantomKing: 1, seer: 1, witch: 1, villager: 5 });
  kill(t, t.who('seer'));
  t.waitFor('phantomKing');
  use(t, t.who('phantomKing'), 'cloak');
  until(t, 'speech');
  expect(idle(t.s.game!.state, 'seer', 2)).toBe(false);
  expect(idle(t.s.game!.state, 'phantomKing', 2)).toBe(false);
  until(t, 'exileVote');
  const target = t.seat(t.who('phantomKing'));
  for (const x of t.tokens) if (x !== t.who('seer')) t.do(x, { type: 'vote', target });
  until(t, 'night');
  expect(idle(t.s.game!.state, 'phantomKing', 2)).toBe(true);
});

it('keeps other phones going offline during the night out of player and screen views', () => {
  const t = play({ wolf: 2, seer: 1, witch: 1, villager: 5 });
  t.waitFor('seer');
  for (const x of ['screen', t.who('villager')]) {
    expect(viewFor(t.s, x, seen(...t.tokens.filter(y => y !== t.who('seer'))))).toEqual(t.view(x));
  }
});

it('uses only the robot seat view to follow votes, with different odds for a pack', () => {
  const t = play({ wolf: 2, seer: 1, witch: 1, villager: 5 });
  until(t, 'exileVote');
  for (const role of ['wolf', 'villager']) {
    const token = t.who(role), game = t.view(token).game!;
    const robot = newRobot(t.seat(token), 123);
    const follows = new Set<number>();
    let passed = 0;
    for (let i = 0; i < 10000; i++) {
      if (vote(robot, game, seat => { follows.add(seat); return seat; }) === null) passed++;
    }
    expect(passed / 10000).toBeCloseTo(role === 'wolf' ? 0.2 : 0.3, 1);
    expect(follows).toEqual(new Set(t.tokens.filter(x => x !== token && (role === 'villager' || t.roleOf(x) === 'wolf')).map(t.seat)));
  }
});

it('keeps the sheriff off in Guess Roles and uses the Psychic alias only on Treasure', () => {
  expect(sheriffRuns(findBoard('guessRoles')!)).toBe(false);
  expect(nameOn('mirror', 'treasure', 'zh')).toBe('通灵师');
  expect(nameOn('mirror', 'classic', 'zh')).toBe('魔镜少女');
});

it('applies the detective’s last choice when the verdict times out', () => {
  const t = play({ wolf: 2, detective: 1, dog: 1, witch: 1, villager: 5 });
  until(t, 'speech');
  const detective = t.who('detective'), target = t.seat(t.who('wolf'));
  use(t, detective, 'investigate');
  until(t, 'verdict');
  t.do(detective, { type: 'choose', skill: 'accuse', targets: [target] });
  t.wait();
  expect(t.stage).toMatchObject({ kind: 'news', events: [{ type: 'revealed', seat: target, role: 'wolf', dead: true }] });
});

it.each(['hunter', 'villager'])('asks a dead %s about exit skills without giving the card away', role => {
  const t = play({ wolf: 2, hunter: 1, witch: 1, villager: 5 });
  const victim = t.who(role);
  kill(t, victim);
  until(t, 'exit');
  expect(t.view(victim).game!.me!.day!.asked).toBe(true);
});

it('keeps the shield public after a failed explosion without publishing the target card', () => {
  const t = play({ wolf: 2, awakenedWhiteWolfKing: 1, awakenedGuard: 1, witch: 1, villager: 5 });
  until(t, 'speech');
  const target = t.who('witch'), seat = t.seat(target);
  use(t, t.who('awakenedGuard'), 'wardByDay', target);
  use(t, t.who('awakenedWhiteWolfKing'), 'induce', target);
  until(t, 'exileVote');
  for (const token of [...t.tokens, 'screen']) {
    const status = t.view(token).game!.seats[seat - 1]!;
    expect(status.shielded).toBe(true);
    expect(status.role).toBeNull();
  }
});
