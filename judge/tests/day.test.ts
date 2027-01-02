import { describe, expect, it } from 'vitest';
import { roles } from '../shared/boards.ts';
import type { Stage } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { migrate, lineRead, type RoomState } from '../worker/room-state.ts';
import { Table } from './table.ts';

/** Seat numbers by role, for the deal with this seed. */
function morning({ kill = 'villager', poison, signup = [] as string[], seed = 7 }: { kill?: string; poison?: string; signup?: string[]; seed?: number } = {}) {
  const t = Table.start('classic', 12, seed);
  for (const token of t.tokens) t.do(token, { type: 'ready' });
  const victim = t.who(kill);
  const cast = Object.fromEntries(t.tokens.map((x) => [x, t.roleOf(x)]));
  t.waitFor('wolves');
  for (const x of t.tokens) if (t.turn(x)) t.do(x, { type: 'move', skill: 'wolfVote', targets: [t.seat(victim)] });
  t.waitFor('witch');
  if (poison) t.do(t.who('witch'), { type: 'move', skill: 'poison', targets: [t.seat(t.who(poison))] });
  while (t.stage.kind === 'night') t.wait();
  expect(t.stage).toEqual({ kind: 'signup', day: 1, dawn: true });
  for (const x of signup) t.do(x, { type: 'signup', join: true });
  const wolves = t.tokens.filter((x) => roles[cast[x]!]!.camp === 'wolf');
  return { t, victim, cast, wolves, rest: t.tokens.filter((x) => x !== victim && !wolves.includes(x)) };
}
/** Goes on until this stage, ending the talk as the host would. */
function until(t: Table, kind: Stage['kind']) {
  for (let i = 0; t.stage.kind !== kind; i++) {
    expect(i, `never got to ${kind}`).toBeLessThan(50);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
}
const day = (t: Table, token: string) => t.view(token).game!.me!.day!;
const news = (t: Table) => (t.stage as Extract<Stage, { kind: 'news' }>).events;

describe('the election', () => {
  it('says nothing about the night, not even to the one who died', () => {
    const { t, victim } = morning();
    const { me, seats } = t.view(victim).game!;
    expect(me!.cards.map((c) => c.role)).toEqual(['villager']);
    expect(seats.every((x) => !x.out && !x.hurt)).toBe(true);
    for (const x of [...t.tokens, 'screen']) expect(JSON.stringify(t.view(x))).not.toMatch(/nightDeaths|wolfVote|causes|unannounced|seed/);
  });

  it('runs with talk and votes, then announces the death, without saying how', () => {
    const { t, victim, rest } = morning({ signup: ['t1', 't2'] });
    expect(t.s.game!.endsAt! - t.now).toBe(14_000);
    t.wait();
    expect(words(t)).toMatch(/^[12] 号先发言，(顺|逆)时针。$/);
    expect(t.stage).toMatchObject({ kind: 'campaign', candidates: [1, 2] });
    expect(t.s.game!.endsAt).toBeNull();
    expect(() => t.do('t3', { type: 'next' })).toThrow('notHost');
    t.do('t1', { type: 'next' });
    expect(t.stage).toEqual({ kind: 'lastCall', day: 1, candidates: [1, 2], withdrawn: [] });
    expect(words(t)).toBe('退水自爆环节。');
    expect(t.s.game!.endsAt! - t.now).toBe(9_000);
    t.wait();
    expect(words(t)).toBe('请警下投票。');
    expect(t.stage).toMatchObject({ kind: 'sheriffVote', voters: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });
    const before = JSON.stringify(t.view('t4'));
    t.do('t3', { type: 'vote', target: 2 });
    expect(day(t, 't3').vote).toBe(2);
    expect(JSON.stringify(t.view('t4'))).toBe(before);
    // The latest vote counts.
    t.do('t3', { type: 'vote', target: null });
    expect(day(t, 't3').vote).toBeNull();
    t.do('t3', { type: 'vote', target: 1 });
    t.do('t3', { type: 'vote', target: 2 });
    expect(() => t.do('t3', { type: 'vote', target: 5 })).toThrow('refused');
    expect(() => t.do('t1', { type: 'vote', target: 2 })).toThrow('refused');
    for (let n = 4; n <= 12; n++) t.do(`t${n}`, { type: 'vote', target: 2 });
    // The last voter has a moment to change it too.
    expect(t.s.game!.endsAt! - t.now).toBe(3_000);
    t.do('t12', { type: 'vote', target: 1 });
    t.wait();
    expect(news(t)[0]).toMatchObject({ votes: { 3: 2, 12: 1 } });
    expect(news(t).map((e) => e.type)).toEqual(['sheriffVote', 'sheriffElected', 'nightDeaths']);
    expect(news(t)[2]).toEqual({ type: 'nightDeaths', seats: [t.seat(victim)] });
    expect(t.view(rest[0]!).game).toMatchObject({ sheriff: 2 });
    expect(t.view('screen').game!.seats[t.seat(victim) - 1]).toMatchObject({ out: 'night', role: null });
  });

  it('gives everyone the same exit stage whether or not somebody can shoot', () => {
    const length = (kill: string) => {
      const { t } = morning({ kill });
      until(t, 'exit');
      const { stage, endsAt } = t.s.game!;
      return { stage, time: endsAt! - t.now };
    };
    expect(length('hunter')).toEqual(length('villager'));
  });
});

/** Everyone who may vote votes for this seat. */
const allVote = (t: Table, target: (voter: number) => number | null) => {
  const { voters } = t.stage as { voters: number[] };
  for (const seat of voters) t.do(`t${seat}`, { type: 'vote', target: target(seat) });
  t.wait();
};
const words = (t: Table, lang: 'zh' | 'en' = 'zh') => dayTexts[lang].say(t.stage as DayStage);

describe('what the judge announces', () => {
  it('comes from what was really done at night: knifed, guarded and saved is out, only saved is not', () => {
    for (const guarded of [true, false]) {
      const t = Table.start('wolfKing', 12, 7);
      for (const token of t.tokens) t.do(token, { type: 'ready' });
      const victim = t.seat(t.who('villager'));
      while (t.stage.kind === 'night') {
        for (const x of t.tokens) {
          const can = t.stage.kind === 'night' && t.stage.part === 'act' ? t.turn(x)?.skills.map((k) => k.skill) ?? [] : [];
          for (const skill of ['wolfVote', 'save', ...(guarded ? ['guard'] : [])]) if (can.includes(skill)) t.do(x, { type: 'move', skill, targets: [victim] });
        }
        t.wait();
      }
      until(t, 'news');
      while (!news(t).some((e) => e.type === 'nightDeaths')) t.wait();
      expect(news(t).at(-1)).toEqual({ type: 'nightDeaths', seats: guarded ? [victim] : [] });
      expect(words(t)).toContain(guarded ? `昨晚 ${victim} 号出局。` : '昨晚平安夜。');
    }
  });

  it('says that day broke once, and gives those who left in the first night last words before the talk', () => {
    const { t, victim } = morning();
    expect(words(t)).toMatch(/^天亮了/);
    t.wait();
    expect(words(t)).not.toContain('天亮了');
    until(t, 'lastWords');
    expect(t.stage).toEqual({ kind: 'lastWords', day: 1, seats: [t.seat(victim)] });
    t.do('t1', { type: 'next' });
    expect(t.stage).toMatchObject({ kind: 'speech', day: 1, start: 'random' });
  });

  it('gives no last words for the second night', () => {
    const { t } = morning();
    until(t, 'exileVote');
    until(t, 'night');
    t.waitFor('wolves');
    const target = t.seat(t.tokens.find((x) => !t.view('screen').game!.seats[t.seat(x) - 1]!.out && !t.turn(x))!);
    for (const x of t.tokens) if (t.turn(x)) t.do(x, { type: 'move', skill: 'wolfVote', targets: [target] });
    until(t, 'news');
    expect(words(t)).toBe(`天亮了，请睁眼。昨晚 ${target} 号出局。没有遗言。`);
    t.wait();
    expect(t.stage.kind).toBe('exit');
    expect(words(t)).toBe('是否发动技能？');
    t.wait();
    expect(t.stage.kind).toBe('speech');
  });

  it('asks everyone who is shot that morning in turn, then lets those who were shot speak', () => {
    const t = Table.start('wolfKing', 12, 7);
    t.do('t1', { type: 'nightfall' });
    const [hunter, king, villager] = [t.who('hunter'), t.who('wolfKing'), t.who('villager')];
    until(t, 'exileVote');
    until(t, 'night');
    t.waitFor('wolves');
    for (const x of t.tokens) if (t.turn(x)?.votes) t.do(x, { type: 'move', skill: 'wolfVote', targets: [t.seat(hunter)] });
    until(t, 'exit');
    t.do(hunter, { type: 'move', skill: 'shoot', targets: [t.seat(king)] });
    expect(words(t)).toBe(`${t.seat(hunter)} 号带走了 ${t.seat(king)} 号。`);
    t.wait();
    expect(words(t)).toBe(`${t.seat(king)} 号是否发动技能？`);
    t.do(king, { type: 'move', skill: 'shoot', targets: [t.seat(villager)] });
    t.wait();
    expect(words(t)).toBe(`${t.seat(villager)} 号是否发动技能？`);
    t.wait();
    expect(t.stage).toEqual({ kind: 'lastWords', day: 2, seats: [t.seat(king), t.seat(villager)] });
  });
});

describe('the election in detail', () => {
  it('reads out who withdraws', () => {
    const { t } = morning({ signup: ['t1', 't2', 't3'] });
    until(t, 'campaign');
    t.do('t2', { type: 'withdraw' });
    expect(t.stage).toMatchObject({ kind: 'campaign', candidates: [1, 3], withdrawn: [2] });
    expect(words(t)).toBe('2 号退水。');
    until(t, 'sheriffVote');
    expect((t.stage as { voters: number[] }).voters).not.toContain(2);
  });

  it('lets candidates withdraw and wolves blow up in the last call, without more time for it', () => {
    const { t, wolves } = morning({ signup: ['t1', 't2', 't3'] });
    until(t, 'lastCall');
    const { endsAt } = t.s.game!;
    t.do('t2', { type: 'withdraw' });
    expect(t.stage).toEqual({ kind: 'lastCall', day: 1, candidates: [1, 3], withdrawn: [2] });
    expect(t.s.game!.endsAt).toBe(endsAt);
    expect(() => t.do('t2', { type: 'withdraw' })).toThrow('refused');
    const before = t.s;
    t.do(wolves[0]!, { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(news(t)[0]).toMatchObject({ type: 'selfDestruct' });
    t.s = before;
    t.do('t3', { type: 'withdraw' });
    expect(news(t).map((e) => e.type)).toEqual(['sheriffElected', 'nightDeaths']);
  });

  it('votes once more after a tie, and a second tie leaves no sheriff', () => {
    const { t } = morning({ signup: ['t1', 't2', 't3'] });
    until(t, 'sheriffVote');
    allVote(t, (seat) => (seat === 12 ? null : seat % 2 ? 1 : 2));
    expect(news(t).map((e) => e.type)).toEqual(['sheriffVote']);
    t.wait();
    expect(t.stage).toMatchObject({ kind: 'campaign', round: 2, candidates: [1, 2] });
    expect(words(t)).toBe('1、2 号平票，请再发言。');
    t.do('t1', { type: 'next' });
    expect(t.stage).toMatchObject({ kind: 'sheriffVote', round: 2, voters: [3, 4, 5, 6, 7, 8, 9, 10, 11, 12] });
    expect(words(t)).toBe('请再投票。');
    allVote(t, (seat) => (seat % 2 ? 1 : 2));
    expect(news(t).map((e) => e.type)).toEqual(['sheriffVote', 'badgeLost', 'nightDeaths']);
    expect(words(t)).toContain('再次平票。');
    expect(t.view('screen').game!.sheriff).toBeNull();
    // Everyone can look up who voted for whom, also later.
    const { votes } = t.view('screen').game!;
    expect(votes).toMatchObject([{ day: 1, type: 'sheriffVote', round: 1 }, { day: 1, type: 'sheriffVote', round: 2 }]);
    expect(votes[0]!.votes).toMatchObject({ 4: 2, 5: 1, 12: null });
  });

  it('goes on the next day when a wolf blows up while people sign up', () => {
    const { t, wolves, rest } = morning();
    const runners = rest.slice(0, 2);
    for (const x of runners) t.do(x, { type: 'signup', join: true });
    t.do(wolves[0]!, { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(news(t).map((e) => e.type)).toEqual(['selfDestruct', 'electionPaused', 'signup', 'nightDeaths']);
    while (t.stage.kind !== 'night') {
      // Whoever died in the first night does not speak on a day that was broken off.
      if (t.stage.kind === 'lastWords') expect(t.stage).toEqual({ kind: 'lastWords', day: 1, seats: [t.seat(wolves[0]!)] });
      if (t.stage.kind === 'lastWords') t.do('t1', { type: 'next' });
      else t.wait();
    }
    while (t.stage.kind === 'night') t.wait();
    expect(t.stage).toMatchObject({ kind: 'campaign', day: 2, dawn: true, resumed: true });
    expect(words(t)).toMatch(/^天亮了，继续竞选。\d+ 号先发言，(顺|逆)时针。$/);
  });

  it('lets the sheriff choose a side, and shows when the choice was left to chance', () => {
    for (const choose of [true, false]) {
      const { t, rest } = morning();
      t.do(rest[0]!, { type: 'signup', join: true });
      until(t, 'direction');
      const sheriff = t.seat(rest[0]!);
      // The buttons name who would speak first. That skips the player who died in the night.
      const { first } = t.stage as { first: { clockwise: number; counter: number } };
      expect(words(t)).toBe('请警长选发言顺序。');
      if (choose) t.do(rest[0]!, { type: 'direction', clockwise: true });
      else t.wait();
      expect(t.stage).toMatchObject({ kind: 'speech', start: choose ? 'chosen' : 'silent' });
      const { order, clockwise } = t.stage as { order: number[]; clockwise: boolean };
      expect(order[0]).toBe(clockwise ? first.clockwise : first.counter);
      expect((t.stage as { order: number[] }).order.at(-1)).toBe(sheriff);
      expect(words(t)).toBe(`${order[0]} 号先发言，${clockwise ? '顺' : '逆'}时针。`);
      const shown = `${choose ? '警长选择' : '警长未选择，随机'}${clockwise ? '警左，顺' : '警右，逆'}时针 ${order[0]} 号开始发言。`;
      // It stays on the screen during the talk.
      const last = t.view('t1').game!.record.at(-1)!;
      expect('order' in last && dayTexts.zh.startsWith(last.order)).toBe(shown);
    }
  });

  it('asks the sheriff who left for the badge', () => {
    const { t, victim } = morning();
    t.do(victim, { type: 'signup', join: true });
    until(t, 'exit');
    const seat = t.seat(victim);
    expect(words(t)).toBe(`是否发动技能？${seat} 号请移交警徽。`);
    // Longer than the 5 seconds for a skill alone.
    expect(t.s.game!.endsAt! - t.now).toBe(19_000);
    const heir = day(t, victim).badge![0]!;
    t.do(victim, { type: 'badge', target: heir });
    t.wait();
    expect(news(t)).toEqual([{ type: 'badgePassed', by: seat, target: heir }]);
    expect(t.view('screen').game!.sheriff).toBe(heir);
  });
  it('gives the badge to whoever was chosen when time is up, without confirming', () => {
    const { t, victim } = morning();
    t.do(victim, { type: 'signup', join: true });
    until(t, 'exit');
    const seat = t.seat(victim);
    expect(words(t)).toBe(`是否发动技能？${seat} 号请移交警徽。`);
    // Longer than the 5 seconds for a skill alone.
    expect(t.s.game!.endsAt! - t.now).toBe(19_000);
    const heir = day(t, victim).badge![0]!;
    t.do(victim, { type: 'choose', skill: 'badge', targets: [heir] });
    t.wait();
    expect(news(t)).toEqual([{ type: 'badgePassed', by: seat, target: heir }]);
  });
});

describe('the news', () => {
  it('ends as soon as the voice has read it out, and only this one', () => {
    const { t } = morning();
    t.wait();
    expect(t.stage.kind).toBe('news');
    const { at } = t.view('t1').game!;
    const now = t.now + 1_200;
    expect(lineRead(t.s, 'another moment', now)).toBe(t.s);
    t.s = lineRead(t.s, at, now);
    expect(t.s.game!.endsAt).toBe(now);
    t.wait();
    const later = t.s;
    expect(lineRead(later, at, now)).toBe(later);
    // Once the question has been asked, a vote or a skill gets its own seconds and no more.
    until(t, 'exit');
    t.s = lineRead(t.s, t.view('t1').game!.at, t.now + 1_000);
    expect(t.s.game!.endsAt! - t.now).toBe(6_600);
    expect(lineRead(t.s, t.view('t1').game!.at, t.now + 2_000)).toBe(t.s);
  });

  it('reads out who is exiled, but not who voted for whom, then asks for last words', () => {
    const { t, rest, cast } = morning();
    until(t, 'exileVote');
    const [out, other] = rest.filter((x) => cast[x] === 'villager').map(t.seat) as [number, number];
    const { voters } = t.stage as { voters: number[] };
    for (const seat of voters) t.do(`t${seat}`, { type: 'vote', target: seat === out ? other : out });
    t.wait();
    expect(words(t)).toBe(`${out} 号被放逐。`);
    // The votes are on every screen, and stay for a moment after the judge has finished.
    expect(news(t)[0]).toMatchObject({ type: 'exileVote', votes: { [out]: other } });
    t.s = lineRead(t.s, t.view('t1').game!.at, t.now + 2_000);
    expect(t.s.game!.endsAt! - t.now).toBe(6_000);
    until(t, 'lastWords');
    expect(words(t)).toBe(`请 ${out} 号发表遗言。`);
  });
});

describe('a tied exile vote', () => {
  it('is only shown, and the judge goes on with who tied', () => {
    const { t } = morning();
    until(t, 'exileVote');
    const { voters, candidates } = t.stage as { voters: number[]; candidates: number[] };
    const [a, b] = candidates as [number, number];
    t.do(`t${voters[0]}`, { type: 'vote', target: a });
    t.do(`t${voters[1]}`, { type: 'vote', target: b });
    for (const seat of voters.slice(2)) t.do(`t${seat}`, { type: 'vote', target: null });
    t.wait();
    expect(t.stage.kind).toBe('news');
    expect(words(t)).toBe('');
    until(t, 'exilePk');
    expect(words(t)).toBe(`${a}、${b} 号平票，请再发言。`);
  });
});

describe('exit skills', () => {
  it('a hunter who was killed may shoot, and nobody else sees the button', () => {
    const { t, victim, wolves } = morning({ kill: 'hunter' });
    until(t, 'exit');
    expect(day(t, victim).skills).toMatchObject([{ skill: 'shoot', pick: 1 }]);
    for (const x of t.tokens) if (x !== victim) expect(day(t, x).skills).toEqual([]);
    const target = t.seat(wolves[0]!);
    t.do(victim, { type: 'move', skill: 'shoot', targets: [target] });
    expect(news(t)).toEqual([{ type: 'shoot', by: t.seat(victim), target }]);
    t.wait();
    expect(t.stage.kind).toBe('exit');
    expect(t.view('screen').game!.seats[target - 1]!.out).toBe('shot');
  });
  it('a shot that was not confirmed counts when time is up', () => {
    const { t, victim, wolves } = morning({ kill: 'hunter' });
    until(t, 'exit');
    const [first, second] = wolves.map(t.seat);
    const others = t.tokens.filter((x) => x !== victim).map((x) => JSON.stringify(t.view(x)));
    t.do(victim, { type: 'choose', skill: 'shoot', targets: [first!] });
    t.do(victim, { type: 'choose', skill: 'shoot', targets: [second!] });
    expect(day(t, victim).draft).toEqual({ skill: 'shoot', target: second });
    // Nobody else can tell, and the time stays the same.
    expect(t.tokens.filter((x) => x !== victim).map((x) => JSON.stringify(t.view(x)))).toEqual(others);
    expect(() => t.do(wolves[0]!, { type: 'choose', skill: 'shoot', targets: [1] })).toThrow('notNow');
    expect(() => t.do(victim, { type: 'choose', skill: 'badge', targets: [1] })).toThrow('notNow');
    t.wait();
    expect(news(t)).toEqual([{ type: 'shoot', by: t.seat(victim), target: second }]);
    t.wait();
    expect(t.stage.kind).toBe('exit');
    expect(day(t, victim).draft).toBeUndefined();
  });
  it('choosing not to shoot, or nothing at all, passes', () => {
    for (const choose of [true, false]) {
      const { t, victim } = morning({ kill: 'hunter' });
      until(t, 'exit');
      if (choose) t.do(victim, { type: 'choose', skill: 'shoot', targets: [] });
      t.wait();
      expect(t.stage.kind).toBe('lastWords');
    }
  });
  it('the hunter learns at night only whether the Nightmare blocked them, never of the poison, and nobody else sees it', () => {
    for (const feared of [true, false]) {
      const t = Table.start('nightmare', 12, 7);
      for (const token of t.tokens) t.do(token, { type: 'ready' });
      const hunter = t.who('hunter');
      t.waitFor('nightmare');
      t.do(t.who('nightmare'), { type: 'move', skill: 'fear', targets: [t.seat(feared ? hunter : t.who('villager'))] });
      t.waitFor('witch');
      t.do(t.who('witch'), { type: 'move', skill: 'poison', targets: [t.seat(hunter)] });
      t.waitFor('hunter');
      expect(t.turn(hunter)).toEqual({ skills: [], picks: [], used: [], sealed: feared, chat: null, ...(!feared && { feared: false }) });
      for (const x of t.tokens) if (x !== hunter) expect(t.turn(x)).toBeNull();
    }
  });
});

describe('the talk and the exile', () => {
  it('exiles the player with most votes, who has last words, and then night 2 begins', () => {
    const { t, wolves } = morning();
    until(t, 'exileVote');
    const target = t.seat(wolves[0]!);
    for (const x of t.tokens) if ((t.stage as { voters?: number[] }).voters?.includes(t.seat(x))) t.do(x, { type: 'vote', target });
    t.wait();
    expect(news(t).map((e) => e.type)).toEqual(['exileVote', 'exiled']);
    t.wait();
    expect(t.stage.kind).toBe('exit');
    t.wait();
    expect(t.stage).toEqual({ kind: 'lastWords', day: 1, seats: [target] });
    t.do('t1', { type: 'next' });
    expect(t.stage).toEqual({ kind: 'night', night: 2, part: 'fall' });
    expect(() => t.do('t1', { type: 'next' })).toThrow('notNow');
  });
  it('goes straight to the night when a wolf blows up', () => {
    const { t, wolves, rest } = morning();
    until(t, 'speech');
    expect(day(t, wolves[0]!).skills).toMatchObject([{ skill: 'selfDestruct', pick: 0 }]);
    expect(day(t, rest[0]!).skills).toEqual([]);
    expect(() => t.do(rest[0]!, { type: 'move', skill: 'selfDestruct', targets: [] })).toThrow('refused');
    t.do(wolves[0]!, { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(news(t)).toEqual([{ type: 'selfDestruct', seat: t.seat(wolves[0]!) }]);
    t.wait();
    expect(t.stage).toEqual({ kind: 'lastWords', day: 1, seats: [t.seat(wolves[0]!)] });
    expect(t.s.game!.endsAt).toBeNull();
    t.do('t1', { type: 'next' });
    expect(t.stage).toMatchObject({ night: 2 });
  });
  it('lets the host end the game by day', () => {
    const { t } = morning();
    t.do('t1', { type: 'endGame' });
    expect(t.view('t2').game).toBeNull();
  });
});

describe('the end', () => {
  it('shows every role and score only once the game is over', () => {
    const { t, wolves } = morning();
    for (const w of wolves) {
      until(t, 'exileVote');
      const target = t.seat(w);
      expect(JSON.stringify(t.view('screen'))).not.toContain('"roles"');
      for (const x of t.tokens) if ((t.stage as { voters?: number[] }).voters?.includes(t.seat(x))) t.do(x, { type: 'vote', target });
      if (w !== wolves.at(-1)) until(t, 'night');
    }
    until(t, 'over');
    expect(t.stage).toMatchObject({ kind: 'over', winner: 'good' });
    const { players, winners, mvp } = t.stage as Extract<Stage, { kind: 'over' }>;
    expect(players).toHaveLength(12);
    // Only one player can have it, and nobody has it when the best are level.
    const won = players.filter((p) => winners.includes(p.seat));
    const best = Math.max(...won.map((p) => p.score));
    const top = won.filter((p) => p.score === best).map((p) => p.seat);
    expect(mvp).toEqual(top.length === 1 ? top : []);
    t.do('t1', { type: 'endGame' });
    expect(t.view('t1').game).toBeNull();
  });
});

describe('rooms saved by an older version', () => {
  it('keep their people but not the game', () => {
    const { t } = morning();
    const moved = migrate({ ...t.s, version: 3 })!;
    expect(moved).toMatchObject({ game: null, members: t.s.members });
    expect(migrate({ ...t.s, version: 2 } as RoomState)).toBeNull();
  });
});

describe('two Seers', () => {
  it('are numbered at random, so the number does not tell who the Shadow Seer is', () => {
    const seen = new Set<number>();
    for (let seed = 1; seed <= 30; seed++) {
      const t = Table.start('lampSeer', 12, seed);
      const { players } = t.s.game!.state;
      seen.add(t.view(t.tokens.find((x) => players[t.seat(x) - 1]!.role === 'lampSeer')!).game!.me!.order!);
    }
    expect([...seen].sort()).toEqual([1, 2]);
  });

  it('wake one after the other, and only each of them knows their turn', () => {
    const t = Table.start('lampSeer', 12, 5);
    const seers = t.tokens.filter((x) => t.roleOf(x) === 'seer');
    expect(seers).toHaveLength(2);
    const order = (x: string) => t.view(x).game!.me!.order;
    expect(seers.map(order).sort()).toEqual([1, 2]);
    for (const x of t.tokens) if (!seers.includes(x)) expect(order(x)).toBeNull();
    t.do('t1', { type: 'nightfall' });
    for (const n of [1, 2]) {
      t.waitFor(`seer${n}`);
      expect(t.tokens.filter((x) => t.turn(x)).map(order)).toEqual([n]);
    }
    for (const x of [...t.tokens, 'screen']) expect(JSON.stringify(t.view(x).game)).not.toContain('lampSeer');
  });
});

describe('a shooter who cannot shoot', () => {
  const at = (t: Table) => { until(t, 'exit'); return t; };
  it('is told why once out, and nobody else is told', () => {
    const { t, cast } = morning({ poison: 'hunter' });
    const hunter = t.tokens.find((x) => cast[x] === 'hunter')!;
    while (t.stage.kind !== 'exit') {
      for (const x of [...t.tokens, 'screen']) expect(JSON.stringify(t.view(x))).not.toContain('"blocked"');
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    expect(day(t, hunter)).toMatchObject({ skills: [], blocked: ['poison'] });
    for (const x of [...t.tokens, 'screen']) if (x !== hunter) expect(JSON.stringify(t.view(x))).not.toContain('"blocked"');
  });
  it('is not told anything when shooting is possible', () => {
    const { t, victim } = morning({ kill: 'hunter' });
    at(t);
    expect(day(t, victim).skills.map((k) => k.skill)).toEqual(['shoot']);
    expect(day(t, victim).blocked).toBeUndefined();
  });
});

describe('a Wolf King who loses a duel', () => {
  // On the preset, and on a custom board with two of them.
  it.each(['lampSeer', 'custom:wolf2-wolfKing2-seer1-witch1-knight1-villager5'])('cannot take anyone along, and only their own phone says why: %s', (board) => {
    const t = Table.start(board, 12, 7);
    const [king, knight] = [t.who('wolfKing'), t.who('knight')];
    t.do('t1', { type: 'nightfall' });
    until(t, 'speech');
    t.do(knight, { type: 'move', skill: 'duel', targets: [t.seat(king)] });
    until(t, 'exit');
    expect(day(t, king)).toMatchObject({ skills: [], blocked: ['duel'] });
    for (const x of [...t.tokens, 'screen']) if (x !== king) expect(JSON.stringify(t.view(x))).not.toContain('"blocked"');
    for (const target of t.tokens) if (target !== king) expect(() => t.do(king, { type: 'move', skill: 'shoot', targets: [t.seat(target)] })).toThrow();
    until(t, 'night');
    expect(t.view('screen').game!.seats.filter((s) => s.out).map((s) => s.seat)).toEqual([t.seat(king)]);
  });
});

describe('a wolf left without its pack', () => {
  it('learns on its own turn at night that it kills alone, and nobody else does', () => {
    const t = Table.start('gargoyle', 12, 7);
    const loner = t.who('gargoyle');
    const pack = t.tokens.filter((x) => roles[t.roleOf(x)]!.camp === 'wolf' && x !== loner).map(t.seat).sort((a, b) => a - b);
    t.do('t1', { type: 'nightfall' });
    for (const target of pack) {
      until(t, 'exileVote');
      expect(t.view(loner).game!.me!.armed).toBeNull();
      allVote(t, () => target);
    }
    while (t.stage.kind !== 'night') {
      expect(t.view(loner).game!.me!.armed).toBeNull();
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    t.waitFor('gargoyle');
    expect(t.view(loner).game!.me!.armed).toEqual(pack);
    for (const x of t.tokens) if (x !== loner) expect(t.view(x).game!.me!.armed).toBeNull();
    expect(JSON.stringify(t.view('screen'))).not.toContain('armed');
    t.waitFor('wolves');
    expect(t.turn(loner)!.skills).toMatchObject([{ skill: 'knife', pick: 1 }]);
  });
});

describe('the Merchant', () => {
  it('has to give a skill in the first night, and later nights go without the step', () => {
    const t = Table.start('merchant', 12, 7);
    const merchant = t.who('merchant');
    t.do('t1', { type: 'nightfall' });
    t.waitFor('merchant');
    const [gift] = t.turn(merchant)!.skills;
    expect(t.turn(merchant)!.skills).toMatchObject([{ skill: 'gift', required: true }]);
    t.do(merchant, { type: 'move', skill: 'gift', targets: [gift!.seats[0]!], choice: gift!.choices[0]! });
    expect(t.turn(merchant)!.used).toMatchObject([{ skill: 'gift', targets: [gift!.seats[0]], choice: gift!.choices[0] }]);
    until(t, 'speech');
    until(t, 'night');
    const played = new Set<string>();
    while (t.stage.kind === 'night') {
      if (t.stage.part === 'act') played.add(t.stage.step);
      t.wait();
    }
    expect(played).toContain('lucky');
    expect(played).not.toContain('merchant');
    expect(played).not.toContain('luckyNotice');
  });
});

describe('the Lucky One', () => {
  /** What the player who got the gift sees in every night's call, in the first four nights. */
  function nights(gift: string, to: 'villager' | 'wolf', { useIn = 0, killed = false } = {}) {
    const t = Table.start('merchant', 12, 7);
    const cast = Object.fromEntries(t.tokens.map((x) => [x, t.roleOf(x)]));
    const lucky = t.tokens.find((x) => cast[x] === to)!;
    t.do('t1', { type: 'nightfall' });
    t.waitFor('merchant');
    t.do(t.who('merchant'), { type: 'move', skill: 'gift', targets: [t.seat(lucky)], choice: gift });
    const seen: Record<number, { skills: string[]; gift: string | null | undefined } | null> = {};
    while (!(4 in seen)) {
      const { stage } = t;
      if (stage.kind === 'night' && stage.part === 'act') {
        if (stage.step === 'wolves' && stage.night === 1 && killed) for (const x of t.tokens) if (t.turn(x)?.votes) t.do(x, { type: 'move', skill: 'wolfVote', targets: [t.seat(lucky)] });
        if (stage.step === 'lucky') {
          const turn = t.turn(lucky);
          seen[stage.night] = turn && { skills: turn.skills.map((k) => k.skill), gift: turn.gift };
          if (stage.night === useIn) t.do(lucky, { type: 'move', skill: gift, targets: [turn!.skills[0]!.seats.find((x) => x !== t.seat(lucky))!] });
        }
      }
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    return seen;
  }
  const unused = (gift: string) => ({ skills: [gift], gift });
  const used = { skills: [], gift: null };

  it.each(['check', 'poison', 'guard'])('is asked every night and can keep the gift: %s', (gift) => {
    expect(nights(gift, 'villager', { useIn: 3 })).toEqual({ 1: unused(gift), 2: unused(gift), 3: unused(gift), 4: used });
    expect(nights(gift, 'villager', { useIn: 1 })).toEqual({ 1: unused(gift), 2: used, 3: used, 4: used });
  });
  it('is called every night too when that player is out, or when nobody got the gift', () => {
    expect(nights('check', 'villager', { killed: true })).toEqual({ 1: unused('check'), 2: null, 3: null, 4: null });
    expect(nights('check', 'wolf')).toEqual({ 1: null, 2: null, 3: null, 4: null });
  });
});

describe('the shield of the Phantom Wolf', () => {
  /** The first day of a game in which the Phantom Wolf raised the shield, or did not. */
  function shielded(raise: boolean) {
    const t = Table.start('detective', 12, 7);
    const [wolf, detective] = [t.who('phantomKing'), t.who('detective')];
    for (const token of t.tokens) t.do(token, { type: 'ready' });
    t.waitFor('phantomKing');
    if (raise) t.do(wolf, { type: 'move', skill: 'cloak', targets: [] });
    until(t, 'speech');
    return { t, wolf, detective, seat: t.seat(wolf) };
  }
  const accuse = ({ t, detective, seat }: ReturnType<typeof shielded>) => {
    t.do(detective, { type: 'move', skill: 'investigate', targets: [] });
    until(t, 'verdict');
    t.do(detective, { type: 'move', skill: 'accuse', targets: [seat] });
  };

  it('keeps the wolf in when the detective names them, and everyone reads why', () => {
    const game = shielded(true);
    const { t, seat } = game;
    accuse(game);
    for (const x of [...t.tokens, 'screen']) {
      const { stage, seats } = t.view(x).game!;
      expect(stage).toMatchObject({ kind: 'news', events: [{ type: 'revealed', seat, role: 'phantomKing', shielded: true }] });
      expect(seats[seat - 1]).toMatchObject({ out: null, role: 'phantomKing' });
    }
    expect(words(t)).toBe(`${seat} 号翻牌为怪盗狼王（顶盾）。平安日。`);
    t.wait();
    expect(t.stage).toEqual({ kind: 'night', night: 2, part: 'fall' });
  });

  it('says the same after an exile vote', () => {
    const { t, seat } = shielded(true);
    until(t, 'exileVote');
    for (const x of t.tokens) if (t.seat(x) !== seat) t.do(x, { type: 'vote', target: seat });
    until(t, 'news');
    expect(news(t)).toMatchObject([{ type: 'exileVote' }, { type: 'revealed', seat, shielded: true }]);
    expect(t.view('t1').game!.seats[seat - 1]!.out).toBeNull();
  });

  it('does not save a wolf who never raised it', () => {
    const game = shielded(false);
    accuse(game);
    expect(news(game.t).map((e) => e.type)).toEqual(['revealed']);
    expect(game.t.view('t1').game!.seats[game.seat - 1]!.out).toBe('named');
  });
});

describe('a vote for sheriff', () => {
  it('is not read out, only who is elected, and stays on the screens for a moment', () => {
    const { t } = morning({ signup: ['t1', 't2', 't3'] });
    until(t, 'sheriffVote');
    allVote(t, (seat) => (seat === 12 ? 2 : 1));
    expect(news(t).map((e) => e.type).slice(0, 2)).toEqual(['sheriffVote', 'sheriffElected']);
    expect(words(t)).toMatch(/^1 号当选警长。/);
    expect(words(t)).not.toContain('投给');
    t.s = lineRead(t.s, t.view('t1').game!.at, t.now + 1_000);
    expect(t.s.game!.endsAt! - t.now).toBe(5_000);
  });
});

describe('the host moves on', () => {
  /** Ends the talk and expects the stage that the host was told, after any announcement. */
  const told = (t: Table) => {
    const { next } = t.view('t1').game!;
    expect(next).not.toBeNull();
    t.do('t1', { type: 'next' });
    if (t.stage.kind === 'news') t.wait();
    expect(t.stage.kind).toBe(next);
    return next;
  };

  it('knows which stage follows each talk', () => {
    const { t, rest, cast } = morning({ signup: ['t1', 't2'] });
    expect(t.view('t1').game!.next).toBeNull();
    until(t, 'campaign');
    expect(told(t)).toBe('lastCall');
    t.wait();
    const { voters } = t.stage as Extract<Stage, { kind: 'sheriffVote' }>;
    voters.forEach((x, i) => t.do(`t${x}`, { type: 'vote', target: i % 2 ? 1 : 2 }));
    until(t, 'campaign');
    expect(told(t)).toBe('sheriffVote');
    until(t, 'lastWords');
    expect(['speech', 'direction']).toContain(told(t));
    until(t, 'speech');
    expect(told(t)).toBe('exileVote');
    const pair = rest.filter((x) => !['idiot', 'hunter'].includes(cast[x]!)).slice(0, 2).map((x) => t.seat(x));
    const now = (t.stage as Extract<Stage, { kind: 'exileVote' }>).voters;
    // Nobody has a badge after two ties, so every vote counts the same.
    now.forEach((x, i) => t.do(`t${x}`, { type: 'vote', target: i < now.length - (now.length % 2) ? pair[i % 2]! : null }));
    until(t, 'exilePk');
    expect(told(t)).toBe('exileVote');
    for (const x of (t.stage as Extract<Stage, { kind: 'exileVote' }>).voters) t.do(`t${x}`, { type: 'vote', target: pair[0]! });
    until(t, 'lastWords');
    expect(told(t)).toBe('night');
  });

  it('names the detective after they step forward', () => {
    const t = Table.start('detective', 12, 7);
    const detective = t.who('detective');
    for (const token of t.tokens) t.do(token, { type: 'ready' });
    until(t, 'speech');
    t.do(detective, { type: 'move', skill: 'investigate', targets: [] });
    until(t, 'speech');
    expect(told(t)).toBe('verdict');
  });

  it('tells everyone that nobody can self-destruct after the detective reveals, until the next day', () => {
    const t = Table.start('detective', 12, 7);
    const calm = () => [...new Set([...t.tokens, 'screen'].map((x) => t.view(x).game!.calm))];
    const skills = (role: string) => t.view(t.who(role)).game!.me!.day!.skills.map((k) => k.skill);
    for (const token of t.tokens) t.do(token, { type: 'ready' });
    until(t, 'speech');
    expect(calm()).toEqual([undefined]);
    expect(skills('wolf')).toEqual(['selfDestruct']);
    t.do(t.who('detective'), { type: 'move', skill: 'investigate', targets: [] });
    until(t, 'speech');
    expect(calm()).toEqual([true]);
    expect(skills('wolf')).toEqual(skills('villager'));
    until(t, 'night');
    expect(calm()).toEqual([undefined]);
  });

  it('shows the same to everyone', () => {
    const { t } = morning({ signup: ['t1'] });
    until(t, 'speech');
    expect(new Set([...t.tokens, 'screen'].map((x) => t.view(x).game!.next))).toEqual(new Set(['exileVote']));
  });
});
