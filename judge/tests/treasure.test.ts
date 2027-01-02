import { describe, expect, it } from 'vitest';
import { content } from '../engine/src/index.ts';
import { boardProblem, boards, campCounts, castText, choicesOf, customId, findBoard, skillText } from '../shared/boards.ts';
import { dealWith } from '../worker/robot-seat.ts';
import { linesOf } from '../src/review-lines.ts';
import { skillLine } from '../src/review-text.ts';
import { Table } from './table.ts';

const board = findBoard('treasure')!;

class Treasure extends Table {
  static deal(ok: (t: Treasure) => boolean = () => true): Treasure {
    for (let seed = 1; ; seed++) {
      const t = new Treasure(Table.start('treasure', 12, seed).s);
      t.do('t1', { type: 'nightfall' });
      if (ok(t)) return t;
    }
  }
  get buried() { return this.s.game!.state.buried!; }
  get god() { return this.buried.find((r) => r !== 'wolf' && r !== 'villager')!; }
  get master() { return this.who('treasureMaster'); }
  pick = (choice: string) => this.do(this.master, { type: 'move', skill: 'pickCard', targets: [], choice });
  use = (x: string, skill: string, target: string) => this.do(x, { type: 'move', skill, targets: [this.seat(target)] });
  /** On to this stage of the day, whatever is in between. */
  until(kind: string) {
    for (let i = 0; this.stage.kind !== kind; i++) {
      if (i > 200 || this.stage.kind === 'over') throw new Error(`Never came to ${kind}`);
      if (this.s.game!.endsAt === null) this.do('t1', { type: 'next' });
      else this.wait();
    }
  }
}

describe('the board of the Treasure Master', () => {
  it('buries the same cards as the engine, and counts who is on the table', () => {
    expect(board.buries).toEqual(content.boards.treasure.buries);
    expect(campCounts(board)).toEqual({ wolf: 4, god: 4, villager: 4, third: 0 });
    expect(castText(board, 'zh')).toBe('通灵师、毒师、蒙面人、猎人、摄梦人（5 选 4）、狼人×2、狼王、盗宝大师、平民×4');
  });

  it('is the only one with the Treasure Master, and the two new specials fit the usual way to play', () => {
    expect(boards.filter((b) => b.roles.treasureMaster).map((b) => b.id)).toEqual(['treasure']);
    expect(choicesOf('wolf')).not.toContain('treasureMaster');
    for (const role of ['poisoner', 'maskedMan']) {
      expect(choicesOf('god')).toContain(role);
      expect(choicesOf('god', 'guess')).not.toContain(role);
      expect(choicesOf('god', 'two')).not.toContain(role);
    }
    expect(boardProblem(findBoard(customId({ wolf: 3, villager: 4, mirror: 1, poisoner: 1, maskedMan: 1 }))!)).toBeNull();
    expect(boardProblem(findBoard(customId({ wolf: 2, villager: 5, treasureMaster: 1 }))!)?.code).toBe('badRoles');
  });

  it('leaves a full table when a robot plays', () => {
    for (let seed = 1; seed < 60; seed++) {
      const deck = dealWith('treasure', 12, seed);
      const n = (r: string) => deck.filter((x) => x === r).length;
      expect([deck.length, n('wolf'), n('villager'), n('wolfKing'), n('treasureMaster')]).toEqual([12, 2, 4, 1, 1]);
    }
  });
});

describe('the night of the Treasure Master', () => {
  it('shows the three cards to him alone, and never the same one twice in a row', () => {
    const t = Treasure.deal();
    t.waitFor('treasureMaster');
    const { master, buried } = t;
    expect(t.turn(master)!.skills).toEqual([expect.objectContaining({ skill: 'pickCard', pick: 0, choices: buried, required: true, confirm: true })]);
    for (const x of ['screen', ...t.tokens]) {
      expect(JSON.stringify(t.view(x)), x).not.toContain('"buried"');
      if (x !== master && x !== 'screen') expect(t.turn(x), x).toBeNull();
    }
    t.pick('wolf');
    t.wait();
    expect(t.view(master).game!.me!.past).toContainEqual({ kind: 'skill', night: 1, skill: 'pickCard', targets: [], choice: 'wolf' });
    t.until('night');
    t.waitFor('treasureMaster');
    expect(t.turn(master)).toMatchObject({ lastCard: 'wolf' });
    expect(t.turn(master)!.skills[0]!.choices).toEqual(buried.filter((r) => r !== 'wolf'));
    expect(() => t.pick('wolf')).toThrow('refused');
  });

  it('gives the skill of a special in the same step, and the Psychic sees that card', () => {
    const t = Treasure.deal((x) => x.god === 'dreamer');
    t.waitFor('treasureMaster');
    t.pick('dreamer');
    expect(t.turn(t.master)).toMatchObject({ used: [{ skill: 'pickCard', choice: 'dreamer' }], skills: [{ skill: 'dream' }] });
    t.waitFor('mirror');
    t.use(t.who('mirror'), 'check', t.master);
    expect(t.turn(t.who('mirror'))!.checked).toEqual([{ seat: t.seat(t.master), result: 'dreamer' }]);
    // He changes every night, so the same player can be checked again.
    t.until('night');
    t.waitFor('treasureMaster');
    t.pick('villager');
    t.waitFor('mirror');
    t.use(t.who('mirror'), 'check', t.master);
    expect(t.turn(t.who('mirror'))!.checked!.map((c) => c.result)).toEqual(['dreamer', 'villager']);
    expect(skillText('mirror', 'treasure').zh).toContain('可以重复查');
    expect(skillText('mirror', 'mirror').zh).toContain('不能重复查');
  });

  it('picks by chance when he does not, and tells him in the morning', () => {
    const t = Treasure.deal();
    t.until('signup');
    const [drawn] = t.view(t.master).game!.me!.drawn;
    expect(drawn!.skill).toBe('pickCard');
    expect(t.buried).toContain(drawn!.choice);
  });

  it('calls the special that nobody was dealt all the same', () => {
    const t = Treasure.deal((x) => x.god === 'mirror');
    t.waitFor('mirror');
    for (const x of t.tokens) expect(t.turn(x), x).toBeNull();
  });

  it('lets the wolves only meet on night 1', () => {
    const t = Treasure.deal();
    t.waitFor('wolves');
    const wolf = t.who('wolf');
    expect(t.turn(wolf)).toMatchObject({ early: true, sealed: false, skills: [] });
    expect(t.turn(wolf)!.teammates).toHaveLength(3);
    expect(t.turn(wolf)!.teammates).not.toContain(t.seat(t.master));
    expect(t.turn(t.master)).toBeNull();
    t.do(wolf, { type: 'chat', text: '你好' });
    expect(() => t.do(wolf, { type: 'move', skill: 'wolfVote', targets: [1] })).toThrow('refused');
    t.until('signup');
    t.until('night');
    t.waitFor('wolves');
    expect(t.turn(wolf)!.early).toBeUndefined();
    expect(t.turn(wolf)!.skills[0]).toMatchObject({ team: true });
  });
});

describe('the Masked Man', () => {
  it('is not told, stays for the talk, and is out before the vote', () => {
    const t = Treasure.deal((x) => x.god !== 'maskedMan' && x.god !== 'poisoner');
    const man = t.who('maskedMan');
    t.waitFor('treasureMaster');
    t.pick('wolf');
    // Poison does nothing to a sleepwalker.
    t.waitFor('dreamer');
    t.use(t.who('dreamer'), 'dream', t.master);
    t.waitFor('poisoner');
    t.use(t.who('poisoner'), 'poison', man);
    t.until('speech');
    const seat = t.seat(man);
    expect(t.view(man).game!.seats[seat - 1]!.out).toBeNull();
    expect(JSON.stringify(t.view(man))).not.toContain('wounded');
    t.until('exileVote');
    const { out, role } = t.view(man).game!.seats[seat - 1]!;
    expect([out, role]).toEqual(['late', 'maskedMan']);
    const record = JSON.stringify(t.view('screen').game!.record);
    expect(record).toContain(JSON.stringify({ type: 'revealed', seat, role: 'maskedMan', dead: true }));
    expect(record).not.toContain('woundedLeaves');
  });

  it('looks like everyone else who left at night when a wolf breaks off the election', () => {
    const t = Treasure.deal((x) => x.god !== 'maskedMan' && x.god !== 'poisoner');
    const man = t.who('maskedMan');
    t.waitFor('dreamer');
    t.use(t.who('dreamer'), 'dream', t.master);
    t.waitFor('treasureMaster');
    t.pick('wolf');
    t.waitFor('poisoner');
    t.use(t.who('poisoner'), 'poison', man);
    t.until('signup');
    t.do(t.who('wolf'), { type: 'move', skill: 'selfDestruct', targets: [] });
    t.until('night');
    const seat = t.seat(man);
    const { out, role } = t.view(man).game!.seats[seat - 1]!;
    expect([out, role]).toEqual(['night', null]);
    const record = JSON.stringify(t.view('screen').game!.record);
    expect(record).toContain(JSON.stringify({ type: 'nightDeaths', seats: [seat] }));
    expect(record).not.toMatch(/woundedLeaves|maskedMan/);
  });

  it('turns the card over before nightfall when a wolf breaks off the talk', () => {
    const t = Treasure.deal((x) => x.god !== 'maskedMan' && x.god !== 'poisoner');
    const man = t.who('maskedMan');
    t.waitFor('dreamer');
    t.use(t.who('dreamer'), 'dream', t.master);
    t.waitFor('treasureMaster');
    t.pick('wolf');
    t.waitFor('poisoner');
    t.use(t.who('poisoner'), 'poison', man);
    t.until('speech');
    t.do(t.who('wolf'), { type: 'move', skill: 'selfDestruct', targets: [] });
    t.until('night');
    const seat = t.seat(man);
    const { out, role } = t.view(man).game!.seats[seat - 1]!;
    expect([out, role]).toEqual(['late', 'maskedMan']);
    const record = JSON.stringify(t.view('screen').game!.record);
    expect(record).toContain(JSON.stringify({ type: 'revealed', seat, role: 'maskedMan', dead: true }));
    expect(record).not.toContain('woundedLeaves');
  });
});

it('the review and the notes name the card', () => {
  expect(skillLine({ skill: 'pickCard', targets: [], choice: 'mirror' }, 'zh', 'treasure')).toBe('选了通灵师');
  const review = { board: 'treasure', players: [{ roles: ['treasureMaster'] }], events: [{ type: 'pickCard', night: 1, by: 1, choice: 'hunter', public: false }, { type: 'wounded', night: 1, by: 1, cause: 'poison', public: false }] } as never;
  expect(linesOf(review, { night: 1 }, 'zh')).toEqual([{ who: '1号盗宝大师', text: '选猎人' }]);
});

describe('the Treasure Master remembers the last dream', () => {
  function first() {
    const t = Treasure.deal((x) => x.god === 'dreamer');
    t.waitFor('treasureMaster');
    t.pick('dreamer');
    return t;
  }
  function again(t: Treasure, extra = false) {
    for (const card of extra ? ['wolf', 'villager', 'dreamer'] : ['wolf', 'dreamer']) {
      t.until('speech');
      t.until('night');
      t.waitFor('treasureMaster');
      t.pick(card);
    }
  }
  it.each([false, true])('only reminds the owner, even with another card in between (%s)', (extra) => {
    const t = first();
    const x = t.who('villager');
    t.use(t.master, 'dream', x);
    again(t, extra);
    expect(t.turn(t.master)?.dreamt).toBe(t.seat(x));
    for (const p of [...t.tokens, 'screen']) if (p !== t.master) expect(t.view(p).game!.me?.turn?.dreamt).toBeUndefined();
    t.use(t.master, 'dream', x);
    t.waitFor('poisoner');
    t.use(t.who('poisoner'), 'poison', x);
    t.until('speech');
    expect(t.s.game!.state.players[t.seat(x) - 1]!.causes).toEqual(['dreamed']);
  });

  it('forgets the first target after a different dream', () => {
    const t = first();
    const x = t.who('villager');
    const y = t.who('hunter');
    t.use(t.master, 'dream', x);
    again(t);
    t.use(t.master, 'dream', y);
    again(t);
    expect(t.turn(t.master)?.dreamt).toBe(t.seat(y));
    t.use(t.master, 'dream', x);
    t.until('speech');
    expect(t.s.game!.state.players[t.seat(x) - 1]!.alive).toBe(true);
  });

  it.each(['hunter', 'wolfKing', 'maskedMan'])('keeps the usual exit rules for %s', (role) => {
    const t = first();
    const x = t.who(role);
    t.use(t.master, 'dream', x);
    again(t);
    t.use(t.master, 'dream', x);
    if (role === 'maskedMan') {
      t.until('speech');
      expect(t.s.game!.state.players[t.seat(x) - 1]!.alive).toBe(true);
      t.until('exileVote');
    } else {
      t.until('exit');
      expect(t.view(x).game!.me!.day?.skills).toEqual([]);
    }
    expect(t.s.game!.state.players[t.seat(x) - 1]!.alive).toBe(false);
  });

  it('blocks the knife and poison on a first dream', () => {
    const t = Treasure.deal((x) => x.god === 'dreamer');
    t.waitFor('treasureMaster');
    t.pick('wolf');
    t.until('speech');
    t.until('night');
    t.waitFor('treasureMaster');
    t.pick('dreamer');
    const x = t.who('villager');
    t.use(t.master, 'dream', x);
    t.waitFor('wolves');
    for (const wolf of t.tokens.filter((p) => t.turn(p)?.votes)) t.use(wolf, 'wolfVote', x);
    t.waitFor('poisoner');
    t.use(t.who('poisoner'), 'poison', x);
    t.until('speech');
    expect(t.s.game!.state.players[t.seat(x) - 1]!.alive).toBe(true);
  });

  it('takes the sleeper along when the Master dies that night', () => {
    const t = first();
    const x = t.who('villager');
    t.use(t.master, 'dream', x);
    t.waitFor('poisoner');
    t.use(t.who('poisoner'), 'poison', t.master);
    t.until('speech');
    expect(t.s.game!.state.players[t.seat(x) - 1]!.causes).toEqual(['dreamed']);
  });

  it('omits the reminder once the last target is out', () => {
    const t = first();
    const x = t.who('villager');
    t.use(t.master, 'dream', x);
    t.until('speech');
    t.until('night');
    t.waitFor('treasureMaster');
    t.pick('wolf');
    t.waitFor('poisoner');
    t.use(t.who('poisoner'), 'poison', x);
    t.until('speech');
    t.until('night');
    t.waitFor('treasureMaster');
    t.pick('dreamer');
    expect(t.turn(t.master)?.dreamt).toBeUndefined();
  });

  it('remembers a target picked by chance', () => {
    const t = first();
    again(t);
    const x = t.s.game!.state.log.find((e) => e.type === 'dream')!.sleeper as number;
    expect(t.turn(t.master)?.dreamt).toBe(x);
    t.use(t.master, 'dream', 't' + x);
    t.until('exileVote');
    expect(t.s.game!.state.players[x - 1]!.alive).toBe(false);
  });
});

it('the regular Dreamer can return to a player after one different dream', () => {
  const t = new Treasure(Table.start('dreamer', 12, 7).s);
  t.do('t1', { type: 'nightfall' });
  const x = t.who('villager');
  for (const target of [x, t.who('hunter'), x]) {
    t.until('night');
    t.waitFor('dreamer');
    t.use(t.who('dreamer'), 'dream', target);
    t.until('speech');
  }
  expect(t.s.game!.state.players[t.seat(x) - 1]!.alive).toBe(true);
});

it.each(['dreamer', 'maskedMan'])('keeps the Dreamer call and Hunter message identical with %s buried', god => {
  const t = Treasure.deal(x => x.god === god);
  t.waitFor('dreamer');
  t.waitFor('poisoner');
  const hunter = t.who('hunter');
  t.use(t.who('poisoner'), 'poison', hunter);
  t.until('exit');
  expect(t.view(hunter).game!.me!.day!.blocked).toEqual(['poisonOrDream']);
});
