import { describe, expect, it } from 'vitest';
import { content, FLOW_ACTIONS } from '../engine/src/index.ts';
import { boards, roles } from '../shared/boards.ts';
import { steps } from '../shared/steps.ts';
import { parseMessage } from '../worker/parse.ts';
import { pastLines } from '../src/past-text.ts';
import { customBoards } from './custom-boards.ts';
import { Table } from './table.ts';

const classic = (seed = 7) => {
  const t = Table.start('classic', 12, seed);
  for (const token of t.tokens) t.do(token, { type: 'ready' });
  return t;
};

describe('board data', () => {
  it('matches the engine, so a new engine cannot drift from the pages', () => {
    for (const b of boards) {
      const count: Record<string, number> = {};
      const real = content.boards[b.id as keyof typeof content.boards]!;
      for (const id of 'roles' in real ? real.roles : real) count[id] = (count[id] ?? 0) + 1;
      expect(b.roles, b.id).toEqual(count);
    }
    expect(boards.map((b) => b.id).sort()).toEqual(Object.keys(content.boards).sort());
  });
});

// Boards that begin by day have their own test, guess.test.ts.
describe.each([...boards.filter((b) => !b.guess), ...customBoards(26), ...customBoards(26, 'two')])('night 1 on $id', (b) => {
  it.each([1, 2, 3])('runs to the morning with seed %i, leaking nothing', (seed) => {
    const t = Table.start(b.id, b.players, seed);
    for (const token of t.tokens) for (const c of t.view(token).game!.me!.cards) expect(roles).toHaveProperty(c.role);
    for (const token of t.tokens) t.do(token, { type: 'ready' });

    const played: string[] = [];
    while (t.stage.kind === 'night') {
      const { stage } = t;
      if (stage.part === 'act') {
        played.push(stage.step);
        expect(steps).toHaveProperty(stage.step);
        for (const token of t.tokens) playTurn(t, token);
      }
      // The big screen and the players whose turn it is not get the public part only.
      expect(t.view('screen').game!.me).toBeNull();
      t.wait();
    }
    // The Bear is heard before the election.
    if (b.roles.bear) expect(t.stage).toMatchObject({ kind: 'news', day: 1, dawn: true, events: [{ type: 'roar' }] });
    else expect(t.stage).toMatchObject({ kind: 'signup', day: 1, dawn: true });
    expect(new Set(played).size).toBe(played.length);
    expect(played).toContain('wolves');
  });
});

/** Uses the first allowed choice of every skill. Nothing the page offers may be refused. */
function playTurn(t: Table, token: string) {
  const others = t.tokens.filter((x) => x !== token);
  for (let i = 0; i < 5; i++) {
    const turn = t.turn(token);
    const k = turn?.skills.find((x) => x.team ? turn.votes![t.seat(token)] === undefined : x.seats.length >= x.pick);
    if (!k) return;
    const before = new Map(others.map((x) => [x, JSON.stringify(t.view(x))]));
    t.do(token, { type: 'move', skill: k.skill, targets: k.seats.slice(0, k.pick), choice: k.choices[0] });
    // Acting must not change anything for people outside the pack, not even their network traffic.
    for (const x of others) if (!t.turn(x)?.teammates) expect(JSON.stringify(t.view(x)), `${t.seat(x)} noticed ${k.skill}`).toBe(before.get(x));
    if (k.team) return;
  }
}

describe('dealing', () => {
  it('only shows your own card', () => {
    const t = Table.start('classic', 12, 7);
    for (const token of t.tokens) {
      const text = JSON.stringify(t.view(token));
      const mine = t.roleOf(token);
      for (const id of Object.keys(roles)) if (id !== mine) expect(text).not.toContain(`"role":"${id}"`);
      expect(text).not.toContain('seed');
    }
    expect(t.view('screen').game!.me).toBeNull();
  });
  it('waits for everyone, or for the host', () => {
    const t = Table.start('classic', 12, 7);
    t.do('t2', { type: 'ready' });
    t.do('t2', { type: 'ready' });
    expect(t.view('t3').game).toMatchObject({ ready: 1, stage: { kind: 'cards' } });
    expect(() => t.do('t2', { type: 'nightfall' })).toThrow('notHost');
    t.do('t1', { type: 'nightfall' });
    expect(t.stage).toEqual({ kind: 'night', night: 1, part: 'fall' });
  });
  it('lets a dual-identity player swap the two cards until nightfall', () => {
    const t = Table.start('dualIdentity', boards.find((b) => b.id === 'dualIdentity')!.players, 3);
    const roleIds = () => t.view('t1').game!.me!.cards.filter((c) => !c.copied).map((c) => c.role);
    const before = roleIds();
    expect(t.view('t1').game!.me!.cards).toHaveLength(2);
    t.do('t1', { type: 'swapCards' });
    if (before.length === 2) expect(roleIds()).toEqual([...before].reverse());
    t.do('t1', { type: 'nightfall' });
    expect(() => t.do('t1', { type: 'swapCards' })).toThrow('notNow');
  });
  it('shows a dual-identity player both cards after losing one, but not before the judge has said so', () => {
    const t = Table.start('dualIdentity', boards.find((b) => b.id === 'dualIdentity')!.players, 3);
    const me = (token: string) => t.view(token).game!.me!;
    const before = Object.fromEntries(t.tokens.map((x) => [x, me(x).cards]));
    t.do('t1', { type: 'nightfall' });
    t.waitFor('wolves');
    const pack = t.tokens.filter((x) => t.turn(x)?.teammates);
    const victim = t.tokens.find((x) => !pack.includes(x))!;
    for (const x of pack) t.do(x, { type: 'move', skill: 'wolfVote', targets: [t.seat(victim)] });
    while (!t.s.game!.state.unannounced.length) t.wait();
    expect(t.s.game!.state.players[t.seat(victim) - 1]!.lost).toHaveLength(1);
    expect(me(victim)).toMatchObject({ cards: before[victim], lost: [] });
    for (let i = 0; t.s.game!.state.unannounced.length && i < 30; i++) {
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    const [first, second] = before[victim]!;
    expect(me(victim)).toMatchObject({ cards: [second], lost: [first] });
    // Nobody else is told which card it was.
    for (const x of t.tokens.filter((x) => x !== victim)) expect(me(x).lost).toEqual([]);
  });
  it('calls the Golden Babies in the first night only', () => {
    const t = Table.start('dualIdentity', boards.find((b) => b.id === 'dualIdentity')!.players, 3);
    t.do('t1', { type: 'nightfall' });
    const called: number[] = [];
    for (let i = 0; i < 200 && !(t.stage.kind === 'night' && t.stage.night === 3) && t.stage.kind !== 'over'; i++) {
      if (t.stage.kind === 'night' && t.stage.part === 'act' && t.stage.step === 'goldenBaby') called.push(t.stage.night);
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    expect(t.stage).toMatchObject({ kind: 'night', night: 3 });
    expect(called).toEqual([1]);
  });
  it('locks the seats while a game is on', () => {
    const t = Table.start('classic', 12, 7);
    expect(() => t.do('t2', { type: 'stand' })).toThrow('gameOn');
    expect(() => t.do('t2', { type: 'leave' })).toThrow('gameOn');
    expect(() => t.do('t1', { type: 'setBoard', board: 'mirror' })).toThrow('gameOn');
    t.do('t1', { type: 'endGame' });
    expect(t.view('t2').game).toBeNull();
  });
});

describe('the classic night', () => {
  it('a wolf can take back a vote until the step ends', () => {
    const t = Table.start('classic', 12, 5);
    t.do('t1', { type: 'nightfall' });
    t.waitFor('wolves');
    const [wolf, other] = t.tokens.filter((x) => t.roleOf(x) === 'wolf') as [string, string];
    const villager = t.who('villager');
    t.do(wolf, { type: 'move', skill: 'wolfVote', targets: [t.seat(villager)] });
    t.do(wolf, { type: 'takeBack' });
    expect(t.turn(other)!.votes).toEqual({});
    expect(() => t.do(villager, { type: 'takeBack' })).toThrow('notNow');
    t.waitFor('witch');
    expect(t.turn(t.who('witch'))!.knives).toEqual([]);
  });

  it('wolves see each other and share votes and chat; nobody else does', () => {
    const t = classic();
    t.waitFor('wolves');
    const wolves = t.tokens.filter((x) => roles[t.roleOf(x)]!.camp === 'wolf');
    const rest = t.tokens.filter((x) => !wolves.includes(x));
    t.do(wolves[0]!, { type: 'chat', text: '刀三号' });
    t.do(wolves[0]!, { type: 'move', skill: 'wolfVote', targets: [3] });
    for (const w of wolves) {
      expect(t.turn(w)).toMatchObject({ chat: [{ text: '刀三号' }], votes: { [t.seat(wolves[0]!)]: 3 } });
      expect(t.turn(w)!.teammates!.slice().sort()).toEqual(wolves.map(t.seat).sort());
    }
    for (const x of rest) {
      expect(t.turn(x)).toBeNull();
      expect(JSON.stringify(t.view(x))).not.toContain('刀三号');
      expect(() => t.do(x, { type: 'chat', text: '你好' })).toThrow('notNow');
      expect(() => t.do(x, { type: 'move', skill: 'wolfVote', targets: [3] })).toThrow('refused');
    }
  });

  it.each([['nightmare', 'nightmare', '梦魇'], ['beauty', 'wolfBeauty', '狼美人'], ['wolfKing', 'wolfKing', '狼王']])('the pack on %s knows which wolf each of them is, and nobody else learns it', (board, special, name) => {
    const t = Table.start(board, 12, 7);
    const big = t.who(special);
    const wolves = t.tokens.filter((x) => roles[t.roleOf(x)]!.camp === 'wolf');
    t.do('t1', { type: 'nightfall' });
    t.waitFor('wolves');
    for (const w of wolves) expect(t.turn(w)!.packRoles).toEqual(Object.fromEntries(wolves.map((x) => [t.seat(x), t.roleOf(x)])));
    while (t.stage.kind === 'night') t.wait();
    for (const x of t.tokens) {
      const { past } = t.view(x).game!.me!;
      const text = pastLines(past, t.seat(x), 'zh', '').map((l) => l.text).join('\n');
      if (wolves.includes(x)) {
        for (const w of wolves) expect(text).toContain(`${t.seat(w)} 号${w === big ? name : '狼人'}`);
      } else {
        expect(JSON.stringify(past)).not.toContain(special);
      }
    }
    expect(JSON.stringify(t.view('screen').game)).not.toContain('packRoles');
  });

  it('tells the pack who is who even when it is blocked the first night', () => {
    const t = Table.start('nightmare', 12, 7);
    const [big, small] = [t.who('nightmare'), t.who('wolf')];
    t.do('t1', { type: 'nightfall' });
    while (!t.turn(big)?.skills.some((k) => !k.team)) t.wait();
    const [fear] = t.turn(big)!.skills;
    t.do(big, { type: 'move', skill: fear!.skill, targets: [t.seat(small)] });
    while (t.stage.kind === 'night') t.wait();
    const [first] = pastLines(t.view(small).game!.me!.past, t.seat(small), 'zh', '');
    expect(first!.text).toMatch(new RegExp(`狼队：.*${t.seat(big)} 号梦魇.*狼队不能刀`));
  });

  it.each([['mirror', 'hiddenWolf'], ['mechArmor', 'hiddenWolf'], ['mechArmor', 'armorWolf'], ['gargoyle', 'gargoyle'], ['dance', 'masker']])('on %s the wolf that does not meet the pack neither sees it nor is seen', (board, loner) => {
    const t = Table.start(board, boards.find((b) => b.id === board)!.players, 7);
    const alone = t.who(loner);
    t.do('t1', { type: 'nightfall' });
    t.waitFor('wolves');
    expect(t.turn(alone)).toBeNull();
    for (const x of t.tokens.filter((y) => t.roleOf(y) === 'wolf')) expect(t.turn(x)!.packRoles).not.toHaveProperty(String(t.seat(alone)));
    while (t.stage.kind === 'night') t.wait();
    for (const x of t.tokens) if (x !== alone) expect(JSON.stringify(t.view(x).game!.me!.past)).not.toContain(`"${loner}"`);
    expect(t.view(alone).game!.me!.past.some((n) => n.kind === 'pack')).toBe(false);
  });

  it('the pack can read its chat again by day, night by night, and nobody else can', () => {
    const t = classic();
    t.waitFor('wolves');
    const wolves = t.tokens.filter((x) => roles[t.roleOf(x)]!.camp === 'wolf');
    t.do(wolves[0]!, { type: 'chat', text: '刀三号' });
    while (t.stage.kind === 'night') t.wait();
    for (const x of t.tokens) {
      const past = t.view(x).game!.me!.past.filter((n) => n.kind === 'chat');
      expect(past).toEqual(wolves.includes(x) ? [{ kind: 'chat', night: 1, pack: true, lines: [{ seat: t.seat(wolves[0]!), text: '刀三号' }] }] : []);
    }
    const mate = wolves[1]!;
    expect(pastLines(t.view(mate).game!.me!.past, t.seat(mate), 'zh', '')).toContainEqual({ night: '聊天', text: `${t.seat(wolves[0]!)} 号：刀三号` });
    expect(JSON.stringify(t.view('screen'))).not.toContain('刀三号');
  });

  it('the witch cannot save anyone who was not attacked', () => {
    const t = classic();
    t.waitFor('wolves');
    const target = t.seat(t.who('villager'));
    for (const x of t.tokens) if (t.turn(x)) t.do(x, { type: 'move', skill: 'wolfVote', targets: [target] });
    t.waitFor('witch');
    const witch = t.who('witch');
    expect(t.turn(witch)!.skills.find((k) => k.skill === 'save')!.seats).toEqual([target]);
    for (let seat = 1; seat <= 12; seat++) if (seat !== target) expect(() => t.do(witch, { type: 'move', skill: 'save', targets: [seat] })).toThrow('refused');
  });

  it('the witch sees the attack, and the seer gets a result only they can see', () => {
    const t = classic();
    t.waitFor('wolves');
    const target = t.seat(t.who('villager'));
    for (const x of t.tokens) if (t.turn(x)) t.do(x, { type: 'move', skill: 'wolfVote', targets: [target] });
    t.waitFor('witch');
    expect(t.turn(t.who('witch'))).toMatchObject({ knives: [target], potions: { save: true, poison: true } });
    t.do(t.who('witch'), { type: 'move', skill: 'save', targets: [target] });
    expect(t.turn(t.who('witch'))).toMatchObject({ skills: [], potions: { save: false } });

    t.waitFor('seer');
    const wolf = t.tokens.find((x) => roles[t.roleOf(x)]!.camp === 'wolf')!;
    t.do(t.who('seer'), { type: 'move', skill: 'check', targets: [t.seat(wolf)] });
    for (const x of t.tokens) {
      if (x === t.who('seer')) expect(t.turn(x)!.checked).toEqual([{ seat: t.seat(wolf), result: 'wolf' }]);
      else expect(JSON.stringify(t.view(x))).not.toContain('checked');
    }
  });

  it('every step runs its full time and the host cannot skip or stop it', () => {
    const t = classic();
    t.waitFor('seer');
    const { endsAt } = t.s.game!;
    expect(endsAt! - t.now).toBe(19_000);
    t.do(t.who('seer'), { type: 'move', skill: 'check', targets: [t.turn(t.who('seer'))!.skills[0]!.seats[0]!] });
    expect(t.s.game!.endsAt).toBe(endsAt);
    for (const a of [{ type: 'endGame' }, { type: 'nightfall' }] as const) expect(() => t.do('t1', a)).toThrow('notNow');
    t.now = endsAt!;
    expect(() => t.do(t.who('seer'), { type: 'chat', text: '晚了' })).toThrow('tooLate');
  });
});

describe('messages from browsers', () => {
  it.each(FLOW_ACTIONS)('never take "%s" for a skill, so no player can end a step for everyone', (skill) => {
    const t = classic();
    const asleep = t.who('villager');
    const refused = () => {
      const { s } = t;
      expect(() => t.do(asleep, { type: 'move', skill, targets: [] })).toThrow('badRequest');
      expect(t.s).toBe(s);
    };
    t.waitFor('wolves');
    refused();
    while (t.stage.kind !== 'signup') t.wait();
    refused();
  });

  it.each([
    'x', 'null', '[]', '{}', '{"type":"toString"}', '{"type":"sit"}', '{"type":"sit","seat":"3"}',
    '{"type":"move","skill":"knife","targets":3}', '{"type":"move","skill":"knife","targets":[1.5]}',
    '{"type":"move","targets":[]}', '{"type":"chat"}', `{"type":"chat","text":"${'a'.repeat(3000)}"}`,
  ])('refuses %.40s', (raw) => expect(() => parseMessage(raw)).toThrow('badRequest'));
  it('accepts a move', () => {
    expect(parseMessage('{"type":"move","skill":"knife","targets":[3]}')).toMatchObject({ targets: [3] });
  });
});
