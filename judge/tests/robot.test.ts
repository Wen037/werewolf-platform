import { describe, expect, it } from 'vitest';
import { boards, campCounts, findBoard, robotFits } from '../shared/boards.ts';
import { finishedGame } from '../worker/review-store.ts';
import { dealWith } from '../worker/robot-seat.ts';
import { readOrder } from '../worker/robot.ts';
import { addMember, applyAction, newRoom, viewFor, type RoomState } from '../worker/room-state.ts';
import { linesOf } from '../src/review-lines.ts';
import { customBoards } from './custom-boards.ts';
import { act, seen, Table } from './table.ts';

const fits = boards.filter(robotFits);

/** Everyone but the last seat is a person; the robot sits there. Seats 1 to n-1 hold the tokens `t<n>`. */
function start(board: string, seed: number): Table {
  const { players } = findBoard(board)!;
  let s: RoomState = newRoom('4821', '375', board, 't1', '玩家1', 'a1');
  for (let n = 2; n < players; n++) s = addMember(s, `t${n}`, 'player', `玩家${n}`, `a${n}`);
  for (let n = 1; n < players; n++) s = act(s, `t${n}`, { type: 'sit', seat: n });
  s = act(s, 't1', { type: 'addRobot', seat: players, lang: 'zh' });
  let next = seed;
  const outside = { now: 0, seed: () => (next = (Math.imul(next, 48271) + 11) >>> 0), id: () => '00000000-0000-4000-8000-000000000001', online: new Set<string>() };
  return new Table(applyAction(s, 't1', { type: 'start' }, outside));
}

const robotRole = (t: Table) => t.s.game!.state.players.at(-1)!.role;
/** The first deal in which the robot has this role. */
function startAs(role: string, board = 'classic'): Table {
  for (let seed = 1; ; seed++) {
    const t = start(board, seed);
    if (robotRole(t) === role) return t;
  }
}
const robot = (t: Table) => t.s.game!.robot!;
const mates = (t: Table) => t.s.game!.state.players.filter((p) => p.role === 'wolf' && p.seat !== robot(t).seat).map((p) => p.seat);
/** Ends whatever is on, also a talk that waits for the host. */
const go = (t: Table) => (t.s.game!.endsAt === null ? t.do('t1', { type: 'next' }) : t.wait());
const until = (t: Table, kind: string) => {
  for (let i = 0; t.stage.kind !== kind; i++) {
    if (i > 200 || t.stage.kind === 'over') throw new Error(`Never came to ${kind}`);
    go(t);
  }
};
const wolfChat = (t: Table) => t.view(`t${mates(t)[0]}`).game!.me!.turn!.chat!;
const night = (t: Table) => { t.do('t1', { type: 'nightfall' }); };

describe('a robot in the lobby', () => {
  const twoCards = boards.find((b) => b.cardsEach > 1)!.id;

  it('fits every board with one card each, a villager and a plain wolf', () => {
    expect(boards.filter((b) => !robotFits(b)).map((b) => b.id)).toEqual(boards.filter((b) => b.cardsEach > 1 || b.guess).map((b) => b.id));
    expect(robotFits(findBoard('custom:guess:wolf2-witch1-villager4')!)).toBe(false);
    expect(robotFits(findBoard('custom:wolf2-witch1-villager4')!)).toBe(true);
    expect(robotFits(findBoard('custom:wolf2-seer1-witch1-hunter1')!)).toBe(false);
  });

  it('is added and taken away by the host only, once, and never on a board it cannot play', () => {
    let s = newRoom('4821', '375', 'classic', 't1', '玩家1', 'a1');
    s = addMember(s, 't2', 'player', '玩家2', 'a2');
    expect(() => act(s, 't2', { type: 'addRobot', seat: 5, lang: 'zh' })).toThrow('notHost');
    s = act(s, 't1', { type: 'addRobot', seat: 5, lang: 'zh' });
    expect(viewFor(s, 't2', seen()).seats[4]).toEqual({ seat: 5, name: '机器人', avatar: 'robot', online: true, robot: true });
    expect(() => act(s, 't1', { type: 'addRobot', seat: 6, lang: 'zh' })).toThrow('badRequest');
    expect(() => act(s, 't2', { type: 'sit', seat: 5 })).toThrow('seatTaken');
    expect(act(s, 't1', { type: 'setBoard', board: 'wolfKing' }).members.robot).toBeDefined();
    expect(act(s, 't1', { type: 'setBoard', board: twoCards }).members.robot).toBeUndefined();
    const without = act(s, 't1', { type: 'clearSeat', seat: 5 });
    expect(without.members.robot).toBeUndefined();
    expect(() => act(act(without, 't1', { type: 'setBoard', board: twoCards }), 't1', { type: 'addRobot', seat: 5, lang: 'zh' })).toThrow('badRequest');
  });
});

describe('dealing with a robot', () => {
  it('deals the same cards as the board, and the robot is a wolf as often as anyone', () => {
    const count: Record<string, number> = {};
    let otherWolf = 0;
    const deals = 6000;
    const { roles, players } = findBoard('classic')!;
    for (let seed = 1; seed <= deals; seed++) {
      const deck = dealWith('classic', 7, Math.imul(seed, 2654435761));
      const cards: Record<string, number> = {};
      for (const r of deck) cards[r] = (cards[r] ?? 0) + 1;
      expect(cards).toEqual(roles);
      count[deck[6]!] = (count[deck[6]!] ?? 0) + 1;
      if (deck[2]!.startsWith('wolf')) otherWolf++;
    }
    expect(Object.keys(count).sort()).toEqual(['villager', 'wolf']);
    const fair = campCounts(findBoard('classic')!).wolf / players;
    expect(count.wolf! / deals).toBeCloseTo(fair, 1);
    expect(otherWolf / deals).toBeCloseTo(fair, 1);
  });
});

describe('orders from the pack', () => {
  it('reads them when they are typed exactly', () => {
    for (const text of ['5爆', '5 boom', '5 Boom']) expect(readOrder(text, 5), text).toEqual({ boom: true });
    for (const text of ['5不爆', '5 no boom']) expect(readOrder(text, 5), text).toEqual({ boom: false });
    for (const text of ['跟3', 'follow 3', 'Follow 3']) expect(readOrder(text, 5), text).toEqual({ follow: 3 });
    for (const text of ['不跟', 'No follow']) expect(readOrder(text, 5), text).toEqual({ follow: null });
    expect(readOrder('跟12', 5)).toEqual({ follow: 12 });
  });
  it('ignores everything else', () => {
    const talk = ['15爆', '6爆', '爆', '跟', '刀5', '5', '我觉得5爆比较好', '5跳', '', '5自爆', '5号爆', '5 爆', '5爆！', '５爆', '5爆吧', '5别爆', '跟 3', '跟3号', '5跟3', '跟票3', '跟03', '跟3吧', '不跟3', '跟0'];
    for (const text of talk) expect(readOrder(text, 5), text).toBeNull();
  });
});

describe('a robot wolf', () => {
  it('says how to order it, and stays off the stage', () => {
    const t = startAs('wolf');
    night(t);
    t.waitFor('wolves');
    expect(wolfChat(t).map((c) => c.robot?.say)).toEqual(['hello']);
    until(t, 'signup');
    expect(t.s.game!.state.phase).toMatchObject({ answers: { [robot(t).seat]: false } });
  });

  it('votes for and with whom it was told to, for a day', () => {
    const t = startAs('wolf');
    night(t);
    t.waitFor('wolves');
    const { seat } = robot(t);
    const mate = `t${mates(t)[0]}`;
    const [x, y] = t.s.game!.state.players.filter((p) => p.role === 'villager').map((p) => p.seat) as [number, number];
    t.do(mate, { type: 'chat', text: `跟${seat}` });
    expect(wolfChat(t).at(-1)!.robot).toEqual({ say: 'cannotFollow', target: seat });
    t.do(mate, { type: 'chat', text: `跟${x}` });
    expect(wolfChat(t).at(-1)!.robot).toEqual({ say: 'follow', target: x });
    // Keeps both of them out of danger.
    for (const m of mates(t)) t.do(`t${m}`, { type: 'move', skill: 'wolfVote', targets: [t.s.game!.state.players.find((p) => p.role === 'hunter')!.seat] });
    until(t, 'signup');
    for (const n of [x, y]) t.do(`t${n}`, { type: 'signup', join: true });
    until(t, 'sheriffVote');
    go(t);
    expect(t.view('t1').game!.votes.at(-1)!.votes[seat]).toBe(x);
    until(t, 'exileVote');
    t.do(`t${x}`, { type: 'vote', target: y });
    go(t);
    expect(t.view('t1').game!.votes.at(-1)!.votes[seat]).toBe(y);
    expect(robot(t).follows).toEqual([{ day: 1, round: 1, seat: x }]);
  });

  it('goes by the last order, whoever gave it', () => {
    const t = startAs('wolf');
    night(t);
    t.waitFor('wolves');
    const [a, b] = mates(t).map((x) => `t${x}`) as [string, string];
    const { seat } = robot(t);
    const [x, y] = t.s.game!.state.players.filter((p) => p.role === 'villager').map((p) => p.seat) as [number, number];
    const say = (who: string, text: string) => t.do(who, { type: 'chat', text });
    say(a, `跟${x}`);
    say(b, `跟${y}`);
    expect(robot(t)).toMatchObject({ boom: null, follow: { seat: y } });
    say(a, `${seat}爆`);
    expect(robot(t)).toMatchObject({ boom: 1, follow: null });
    // Neither talk nor an order it cannot carry out replaces the last one.
    const lines = wolfChat(t).length;
    say(b, `跟${x}吧`);
    expect(wolfChat(t)).toHaveLength(lines + 1);
    say(b, `跟${seat}`);
    expect(robot(t)).toMatchObject({ boom: 1, follow: null });
    say(b, `跟${x}`);
    expect(robot(t)).toMatchObject({ boom: null, follow: { seat: x } });
  });

  it('follows its pack eight times out of ten', () => {
    let none = 0;
    const games = 150;
    for (let seed = 1, n = 0; n < games; seed++) {
      const t = start('classic', seed);
      if (robotRole(t) !== 'wolf') continue;
      n++;
      night(t);
      until(t, 'exileVote');
      const { voters } = t.stage as { voters: number[] };
      const target = voters.find((x) => x !== robot(t).seat && !mates(t).includes(x))!;
      for (const m of mates(t)) if (voters.includes(m)) t.do(`t${m}`, { type: 'vote', target });
      const { seat } = robot(t);
      go(t);
      const vote = t.view('t1').game!.votes.at(-1)!.votes[seat];
      if (vote === null) none++;
      else expect(vote).toBe(target);
    }
    expect(none / games).toBeGreaterThan(0.1);
    expect(none / games).toBeLessThan(0.3);
  }, 30_000);

  it('self-destructs at the last call on a day with an election', () => {
    const t = startAs('wolf');
    night(t);
    t.waitFor('wolves');
    const { seat } = robot(t);
    t.do(`t${mates(t)[0]}`, { type: 'chat', text: `${seat}爆` });
    expect(wolfChat(t).at(-1)!.robot!.say).toBe('boomAtCall');
    until(t, 'signup');
    t.do('t1', { type: 'signup', join: true });
    t.do('t2', { type: 'signup', join: true });
    until(t, 'lastCall');
    expect(t.s.game!.state.players[seat - 1]!.alive).toBe(true);
    t.wait();
    expect(t.stage).toMatchObject({ kind: 'news' });
    expect(JSON.stringify(t.stage)).toContain(`"selfDestruct","seat":${seat}`);
  });

  it('self-destructs on a later day as soon as the order is set', () => {
    const t = startAs('wolf');
    night(t);
    until(t, 'exileVote');
    until(t, 'night');
    t.waitFor('wolves');
    const { seat } = robot(t);
    const mate = mates(t).find((x) => t.s.game!.state.players[x - 1]!.alive)!;
    t.do(`t${mate}`, { type: 'chat', text: `${seat}爆` });
    expect(t.turn(`t${mate}`)!.chat!.at(-1)!.robot!.say).toBe('boomAtTalk');
    while (!JSON.stringify(t.s.game!.record).includes('selfDestruct')) { expect(t.stage.kind).not.toBe('exileVote'); t.wait(); }
    expect(t.s.game!.record!.some((e) => 'order' in e && e.day === 2)).toBe(true);
    expect(t.s.game!.state.players[seat - 1]!.out).toBe(true);
  });

  it('kills with most of the pack, and by itself when nobody votes', () => {
    const t = startAs('wolf');
    night(t);
    t.waitFor('wolves');
    const [a, b] = mates(t);
    const good = t.s.game!.state.players.filter((p) => p.role === 'villager').map((p) => p.seat);
    t.do(`t${a}`, { type: 'move', skill: 'wolfVote', targets: [good[0]!] });
    t.do(`t${b}`, { type: 'move', skill: 'wolfVote', targets: [good[0]!] });
    t.wait();
    expect(t.s.game!.state.night.teamVotes.wolfVote).toMatchObject({ [robot(t).seat]: good[0] });
    const alone = startAs('wolf');
    night(alone);
    alone.waitFor('wolves');
    alone.wait();
    const target = alone.s.game!.state.night.teamVotes.wolfVote![robot(alone).seat]!;
    expect([...mates(alone), robot(alone).seat]).not.toContain(target);
  });
});

describe('the talk by day', () => {
  it('passes over the robot, whoever would have been first', () => {
    let first = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const t = start('classic', seed);
      const { seat } = robot(t);
      night(t);
      until(t, 'speech');
      const { order, clockwise } = t.stage as { order: number[]; clockwise: boolean };
      const alive = t.s.game!.state.players.filter((p) => !p.out && p.seat !== seat).map((p) => p.seat);
      expect([...order].sort((a, b) => a - b)).toEqual(alive);
      expect(t.s.game!.record!.find((e) => 'order' in e)).toMatchObject({ order: { first: order[0], clockwise } });
      const { phase } = t.s.game!.state;
      if ('speaking' in t.s.game!.state && JSON.stringify(t.s.game!.state).includes(`"order":[${seat},`) && phase) first++;
    }
    expect(first).toBeGreaterThan(0);
  });

  it('has no last words of the robot, and does not stop for them', () => {
    const t = startAs('villager');
    const { seat } = robot(t);
    night(t);
    until(t, 'exileVote');
    for (const x of (t.stage as { voters: number[] }).voters) if (x !== seat) t.do(`t${x}`, { type: 'vote', target: seat });
    const kinds: string[] = [];
    while (t.stage.kind !== 'night') { go(t); kinds.push(t.stage.kind); }
    expect(t.s.game!.state.players[seat - 1]!.alive).toBe(false);
    expect(kinds).not.toContain('lastWords');
  });

  it('says in a tie that the robot does not talk', () => {
    const t = startAs('villager');
    const { seat } = robot(t);
    night(t);
    until(t, 'exileVote');
    const people = (t.stage as { voters: number[] }).voters.filter((x) => x !== seat);
    const half = Math.floor(people.length / 2);
    people.slice(0, half).forEach((x) => t.do(`t${x}`, { type: 'vote', target: seat }));
    people.slice(half, half * 2).forEach((x) => t.do(`t${x}`, { type: 'vote', target: people[0]! }));
    if (people.length > half * 2) t.do(`t${people.at(-1)}`, { type: 'vote', target: null });
    go(t);
    // The robot's own vote may break the tie.
    if (robot(t).follows.length) return;
    until(t, 'exilePk');
    expect(t.stage).toMatchObject({ tied: [people[0], seat], silent: seat });
  });
});

describe('the vote for the badge', () => {
  it('is pure chance: anyone on stage, or nobody', () => {
    const count: Record<string, number> = {};
    let votes = 0;
    for (let seed = 1; votes < 90; seed++) {
      const t = start('classic', seed);
      night(t);
      until(t, 'signup');
      for (const n of [1, 2]) t.do(`t${n}`, { type: 'signup', join: true });
      until(t, 'sheriffVote');
      for (const n of [3, 4, 5, 6]) t.do(`t${n}`, { type: 'vote', target: 1 });
      go(t);
      const vote = String(t.view('t1').game!.votes.at(-1)!.votes[robot(t).seat]);
      count[vote] = (count[vote] ?? 0) + 1;
      expect(robot(t).follows).toEqual([]);
      votes++;
    }
    expect(Object.keys(count).sort()).toEqual(['1', '2', 'null']);
    for (const n of Object.values(count)) expect(n).toBeGreaterThan(15);
  });
});

describe('a robot that was handed the badge', () => {
  it('sets the order, and hands it on when it leaves', () => {
    const t = startAs('villager');
    const { seat } = robot(t);
    night(t);
    until(t, 'signup');
    for (const n of [1, 2]) t.do(`t${n}`, { type: 'signup', join: true });
    until(t, 'sheriffVote');
    for (const x of (t.stage as { voters: number[] }).voters) if (x !== seat) t.do(`t${x}`, { type: 'vote', target: 1 });
    const sheriff = () => t.s.game!.state.sheriff;
    const out = (target: number) => {
      until(t, 'exileVote');
      for (const x of (t.stage as { voters: number[] }).voters) if (x !== seat) t.do(`t${x}`, { type: 'vote', target });
      t.wait();
    };
    out(1);
    until(t, 'exit');
    t.do('t1', { type: 'badge', target: seat });
    until(t, 'night');
    expect(sheriff()).toBe(seat);
    t.waitFor('wolves');
    const other = t.s.game!.state.players.find((p) => p.alive && p.role !== 'wolf' && p.role !== 'hunter' && p.seat !== seat)!.seat;
    for (const m of mates(t)) if (t.s.game!.state.players[m - 1]!.alive) t.do(`t${m}`, { type: 'move', skill: 'wolfVote', targets: [other] });
    until(t, 'direction');
    go(t);
    expect(t.s.game!.record!.some((e) => 'order' in e && e.day === 2)).toBe(true);
    out(seat);
    until(t, 'night');
    expect(t.s.game!.state.players[seat - 1]!.alive).toBe(false);
    expect(sheriff()).not.toBeNull();
    expect(t.s.game!.state.players[sheriff()! - 1]!.alive).toBe(true);
  });
});

describe('votes of a robot villager', () => {
  it('follows somebody, or abstains, and nobody has to wait for it', () => {
    let followed = 0;
    let none = 0;
    for (let seed = 1; followed + none < 60; seed++) {
      const t = start('classic', seed);
      if (robotRole(t) !== 'villager') continue;
      night(t);
      until(t, 'exileVote');
      const stage = t.stage as { voters: number[] };
      const { seat } = robot(t);
      if (!stage.voters.includes(seat)) continue;
      // Each person votes for the next one, so that every vote is different.
      const people = stage.voters.filter((x) => x !== seat);
      people.forEach((x, i) => t.do(`t${x}`, { type: 'vote', target: people[(i + 1) % people.length]! }));
      expect(t.s.game!.endsAt! - t.now).toBeLessThanOrEqual(3000);
      expect(t.s.game!.ballots).not.toHaveProperty(String(seat));
      t.wait();
      const vote = t.view('t1').game!.votes.at(-1)!.votes[seat]!;
      if (vote === null) none++;
      else {
        followed++;
        expect(people).toContain(robot(t).follows.at(-1)!.seat);
      }
    }
    expect(none).toBeGreaterThan(3);
    expect(followed).toBeGreaterThan(none);
  });
});

describe('secrets', () => {
  it('does and says the same when the others hold other cards that it cannot know of', () => {
    const t = startAs('villager');
    const swapped = structuredClone(t.s);
    const { players } = swapped.game!.state;
    const [wolf, witch] = [players.find((p) => p.role === 'wolf')!, players.find((p) => p.role === 'witch')!];
    [wolf.role, witch.role, wolf.cards, witch.cards] = [witch.role, wolf.role, witch.cards, wolf.cards];
    const seat = robot(t).seat;
    for (const s of [t.s, swapped]) {
      const other = new Table(s);
      night(other);
      until(other, 'signup');
      expect(other.s.game!.state.phase).toMatchObject({ answers: { [seat]: false } });
    }
  });

  it('tells only the pack what it answered, and tells nobody its card', () => {
    const t = startAs('wolf');
    night(t);
    t.waitFor('wolves');
    const outsider = t.s.game!.state.players.find((p) => p.role === 'villager')!.seat;
    const view = JSON.stringify(t.view(`t${outsider}`));
    expect(view).not.toContain('"say"');
  });
});

describe('whole games', () => {
  const all = [...fits, ...customBoards(30).filter(robotFits)];
  it.each(all.map((b) => [b.id]))('plays %s to the end', (id) => {
    for (let seed = 1; seed <= 8; seed++) {
      const t = start(id, seed * 7919);
      let dice = seed;
      const below = (n: number) => (dice = (dice * 48271) % 2147483647) % n;
      const { seat } = robot(t);
      night(t);
      for (let i = 0; t.stage.kind !== 'over'; i++) {
        if (i > 1500) throw new Error('The game does not end');
        const { stage } = t;
        for (const token of t.tokens) {
          if (token === 'robot') continue;
          const { turn, day } = t.view(token).game!.me!;
          if (turn?.teammates?.includes(seat) && turn.chat!.length < 3) t.do(token, { type: 'chat', text: [`${seat}爆`, `跟${1 + below(6)}`, '刀谁'][below(3)]! });
          if (stage.kind === 'signup' && day) t.do(token, { type: 'signup', join: below(4) === 0 });
          if ((stage.kind === 'exileVote' || stage.kind === 'sheriffVote') && stage.voters.includes(t.seat(token))) t.do(token, { type: 'vote', target: stage.candidates[below(stage.candidates.length)]! });
        }
        go(t);
      }
      const over = t.stage as Extract<typeof t.stage, { kind: 'over' }>;
      expect(over.mvp).not.toContain(seat);
      const { events, players, ...rest } = finishedGame(t.s)!;
      const review = { ...rest, endedAt: 0, events, players: players.map((p) => ({ ...p, won: !!p.won, mvp: !!p.mvp, roles: [t.s.game!.state.players[p.seat - 1]!.role as string], items: [] })) } as never;
      for (let n = 1; n <= rest.lastDay; n++) for (const lang of ['zh', 'en'] as const) for (const x of [...linesOf(review, { night: n }, lang), ...linesOf(review, { day: n }, lang)]) expect(x.text).not.toMatch(/undefined|robot[A-Z]/);
    }
  }, 30_000);
});
