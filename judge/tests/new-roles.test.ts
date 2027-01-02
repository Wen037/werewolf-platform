import { describe, expect, it } from 'vitest';
import { nextRandom } from '../engine/src/core/random.ts';
import { customId, findBoard, roles } from '../shared/boards.ts';
import type { PublicEvent, Stage } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { linesOf } from '../src/review-lines.ts';
import { Table } from './table.ts';
import { customBoards } from './custom-boards.ts';

class Game extends Table {
  static of(counts: Record<string, number>, seed = 7) {
    const board = customId(counts);
    const t = new Game(Table.start(board, findBoard(board)!.players, seed).s);
    t.do('t1', { type: 'nightfall' });
    return t;
  }
  readonly cast = Object.fromEntries(this.tokens.map((x) => [x, this.roleOf(x)]));
  /** Everything the judge announced, in order. */
  readonly told: PublicEvent[] = [];
  readonly stages: string[] = [];
  no = (role: string) => this.seat(this.who(role));
  many = (role: string) => this.tokens.filter((x) => this.cast[x] === role);
  isOut = (token: string) => this.view('screen').game!.seats[this.seat(token) - 1]!.out;
  day = (token: string) => this.view(token).game!.me!.day!;
  skills = (token: string) => this.day(token).skills.map((k) => k.skill);
  use = (token: string, skill: string, ...targets: string[]) => this.do(token, { type: 'move', skill, targets: targets.map(this.seat) });
  kill(victim: string) {
    this.waitFor('wolves');
    for (const x of this.tokens) if (this.turn(x)?.votes) this.use(x, 'wolfVote', victim);
  }
  override do(...a: Parameters<Table['do']>) {
    const before = this.stage;
    super.do(...a);
    if (this.stage !== before) this.listen();
  }
  private listen() {
    if (this.stage.kind === 'news') this.told.push(...this.stage.events);
  }
  goOn() {
    if (this.s.game!.endsAt === null) this.do('t1', { type: 'next' });
    else this.wait();
    this.stages.push(this.stage.kind);
    this.listen();
  }
  until(kind: Stage['kind']) {
    for (let i = 0; this.stage.kind !== kind; i++) {
      if (i > 200) throw new Error(`never came to ${kind}`);
      this.goOn();
    }
    return this;
  }
  /** The living vote this player out. */
  vote(target: string, by = this.tokens) {
    this.until('exileVote');
    for (const x of by) if (!this.isOut(x) && (this.stage as { voters: number[] }).voters.includes(this.seat(x))) this.do(x, { type: 'vote', target: this.seat(target) });
  }
  get news() {
    return (this.stage as Extract<Stage, { kind: 'news' }>).events;
  }
  get words() {
    return dayTexts.zh.say(this.stage as DayStage);
  }
}

describe('the White Wolf King', () => {
  it('takes somebody along with the self-destruct, and both have last words', () => {
    const t = Game.of({ wolf: 1, whiteWolfKing: 1, hunter: 1, seer: 1, villager: 5 });
    t.until('speech');
    const [king, victim] = [t.who('whiteWolfKing'), t.who('hunter')];
    const [a, b] = [t.seat(king), t.seat(victim)];
    expect(t.skills(king)).toEqual(['selfDestruct', 'boomTake']);
    t.use(king, 'boomTake', victim);
    expect(t.news).toEqual([{ type: 'revealed', seat: a, role: 'whiteWolfKing' }, { type: 'selfDestruct', seat: a }, { type: 'take', by: a, target: b }]);
    expect(t.isOut(king)).toBe('boom');
    expect(t.isOut(victim)).toBe('taken');
    t.until('exit');
    expect(t.skills(victim)).toEqual(['shoot']);
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: [a, b] });
    t.until('night');
    expect(t.told).not.toContainEqual({ type: 'noLastWords' });
  });

  it('looks like any wolf when taking nobody, and then has last words', () => {
    const t = Game.of({ wolf: 1, whiteWolfKing: 1, hunter: 1, seer: 1, villager: 5 });
    t.until('speech');
    const king = t.who('whiteWolfKing');
    t.use(king, 'selfDestruct');
    expect(t.news).toEqual([{ type: 'selfDestruct', seat: t.seat(king) }]);
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: [t.seat(king)] });
  });
});

describe('two of the same special wolf', () => {
  it('each White Wolf King takes somebody along, on different days', () => {
    const t = Game.of({ wolf: 2, whiteWolfKing: 2, seer: 1, witch: 1, hunter: 1, villager: 7 });
    const [one, two] = t.many('whiteWolfKing');
    const [a, b, c] = t.many('villager');
    t.waitFor('wolves');
    expect(Object.values(t.turn(one!)!.packRoles!).sort()).toEqual(['whiteWolfKing', 'whiteWolfKing', 'wolf', 'wolf']);
    t.until('speech');
    t.use(one!, 'boomTake', a!);
    expect([t.isOut(one!), t.isOut(a!), t.isOut(two!)]).toEqual(['boom', 'taken', null]);
    t.until('night').kill(c!);
    t.until('speech');
    expect(t.skills(two!)).toEqual(['selfDestruct', 'boomTake']);
    t.use(two!, 'boomTake', b!);
    expect([t.isOut(two!), t.isOut(b!)]).toEqual(['boom', 'taken']);
    expect(t.view('screen').game!.seats.filter((x) => x.role === 'whiteWolfKing')).toHaveLength(2);
  });

  it('a White Wolf King may take the other one along', () => {
    const t = Game.of({ wolf: 1, whiteWolfKing: 2, seer: 1, hunter: 1, villager: 7 });
    const [one, two] = t.many('whiteWolfKing');
    t.until('speech');
    t.use(one!, 'boomTake', two!);
    expect([t.isOut(one!), t.isOut(two!)]).toEqual(['boom', 'taken']);
    t.until('night');
  });

  it.each([['wolfBeauty', 'charm'], ['wolfWitch', 'check'], ['eclipseConsort', 'eclipse'], ['phantomKing', 'cloak']])('two of %s act in the same step, each for themselves', (role, skill) => {
    const t = Game.of({ wolf: 1, [role]: 2, seer: 1, hunter: 1, villager: 7 });
    const both = t.many(role);
    const villagers = t.many('villager');
    t.waitFor(role);
    both.forEach((x, i) => {
      const targets = skill === 'cloak' ? [] : [villagers[i]!];
      expect(t.turn(x)!.skills.map((k) => k.skill)).toEqual([skill]);
      t.use(x, skill, ...targets);
      expect(t.turn(x)!.used).toEqual([{ skill, targets: targets.map(t.seat) }]);
    });
  });

  it('only the one charmed by the Wolf Beauty who leaves goes along', () => {
    const t = Game.of({ wolf: 1, wolfBeauty: 2, seer: 1, hunter: 1, villager: 7 });
    const [one, two] = t.many('wolfBeauty');
    const [a, b] = t.many('villager');
    t.waitFor('wolfBeauty');
    t.use(one!, 'charm', a!);
    t.use(two!, 'charm', b!);
    t.vote(one!);
    t.until('news');
    t.until('night');
    expect([t.isOut(one!), t.isOut(a!), t.isOut(two!), t.isOut(b!)]).toEqual(['exile', 'love', null, null]);
  });
});

describe('the Awakened White Wolf King', () => {
  const cast = { wolf: 1, awakenedWhiteWolfKing: 1, awakenedGuard: 1, witch: 1, villager: 5 };
  it('makes a player leave, who takes one along although nobody on the board can shoot', () => {
    const t = Game.of(cast);
    t.until('speech');
    const [king, witch, villager] = [t.who('awakenedWhiteWolfKing'), t.who('witch'), t.who('villager')];
    expect(t.skills(king)).toEqual(['induce']);
    t.use(king, 'induce', witch);
    expect(t.news.map((e) => e.type)).toEqual(['induced']);
    expect(t.words).toBe(`${t.seat(witch)} 号被引爆，今天的发言和投票结束。`);
    expect(t.view('screen').game!.seats[t.seat(witch) - 1]).toMatchObject({ out: 'blown', role: null });
    t.until('exit');
    expect(t.stage).toMatchObject({ asks: true, named: t.seat(witch), blown: true });
    expect(t.skills(witch)).toEqual(['take']);
    t.use(witch, 'take', villager);
    expect(t.news).toEqual([{ type: 'take', by: t.seat(witch), target: t.seat(villager) }]);
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: expect.arrayContaining([t.seat(witch), t.seat(villager)]) });
    t.until('night');
    expect(t.stages).not.toContain('exileVote');
  });

  it.each(['hunter', 'wolfKing', 'villager'] as const)('gives the %s one player to take along, and no other shot', (role) => {
    const t = Game.of({ awakenedWhiteWolfKing: 1, wolf: 1, [role]: 1, seer: 1, idiot: 1, villager: role === 'villager' ? 5 : 4 });
    t.until('speech');
    const [shooter, other] = [t.who(role), t.who('seer')];
    t.use(t.who('awakenedWhiteWolfKing'), 'induce', shooter);
    t.until('exit');
    expect(t.skills(shooter)).toEqual(['take']);
    t.use(shooter, 'take', other);
    expect(t.skills(shooter)).toEqual([]);
  });

  it('leaves the next morning alone when nobody was taken along', () => {
    const t = Game.of({ awakenedWhiteWolfKing: 1, wolf: 1, hunter: 1, seer: 1, idiot: 1, villager: 4 });
    t.until('speech');
    t.use(t.who('awakenedWhiteWolfKing'), 'induce', t.who('seer'));
    t.until('night');
    t.kill(t.who('hunter'));
    t.until('exit');
    expect(t.stage).toMatchObject({ day: 2 });
    expect(t.stage).not.toHaveProperty('blown');
  });

  it('fails on whoever is guarded by day, and the talk goes on', () => {
    const t = Game.of(cast);
    t.until('speech');
    const [king, guard, witch] = [t.who('awakenedWhiteWolfKing'), t.who('awakenedGuard'), t.who('witch')];
    t.use(guard, 'wardByDay', witch);
    expect(t.stage.kind).toBe('speech');
    expect(t.day(guard)).toMatchObject({ skills: [], ward: t.seat(witch) });
    for (const x of [...t.tokens, 'screen']) if (x !== guard) expect(JSON.stringify(t.view(x))).not.toContain('"ward"');
    t.use(king, 'induce', witch);
    expect(t.news).toEqual([{ type: 'induceFailed', seat: t.seat(witch) }]);
    expect(t.words).toBe(`引爆 ${t.seat(witch)} 号失败。`);
    t.goOn();
    expect(t.stage).toMatchObject({ kind: 'speech', start: 'again' });
    // Whoever is guarded cannot be voted out either.
    t.vote(witch);
    t.goOn();
    expect(t.news).toMatchObject([{ type: 'exileVote' }, { type: 'exileHeld', seat: t.seat(witch) }]);
    expect(t.view('screen').game!.seats[t.seat(witch) - 1]).toMatchObject({ out: null, shielded: true });
    expect(t.isOut(witch)).toBeNull();
  });
});

describe('the Awakened Guard', () => {
  it('keeps a wolf in who breaks off the last call, and the election goes on from there', () => {
    const t = Game.of({ wolf: 2, awakenedGuard: 1, seer: 1, villager: 5 });
    const [guard, wolf] = [t.who('awakenedGuard'), t.who('wolf')];
    t.waitFor('awakenedGuard');
    t.do(guard, { type: 'choose', skill: 'guard', targets: [t.seat(wolf)] });
    t.until('signup');
    for (const x of ['t1', 't2']) t.do(x, { type: 'signup', join: true });
    t.until('lastCall');
    t.use(wolf, 'selfDestruct');
    expect(t.news).toEqual([{ type: 'boomFailed', seat: t.seat(wolf) }]);
    expect(t.view('screen').game!.seats[t.seat(wolf) - 1]).toMatchObject({ out: null, role: 'wolf', shielded: true });
    t.goOn();
    expect(t.stage.kind).toBe('lastCall');
    expect(t.skills(wolf)).toEqual([]);
    t.until('sheriffVote');
    // Everyone sees the shield for the rest of the day, and that it is a wolf for the rest of the game.
    t.until('exileVote');
    expect(t.view('t1').game!.seats[t.seat(wolf) - 1]).toMatchObject({ shielded: true });
    t.until('night');
    t.until('speech');
    expect(t.view('screen').game!.seats[t.seat(wolf) - 1]).toMatchObject({ out: null, role: 'wolf' });
    expect(t.view('screen').game!.seats[t.seat(wolf) - 1]!.shielded).toBeUndefined();
  });

  it('keeps a wolf in who loses a duel, and the talk goes on', () => {
    const t = Game.of({ wolf: 2, awakenedGuard: 1, knight: 1, villager: 5 });
    const [guard, wolf, knight] = [t.who('awakenedGuard'), t.who('wolf'), t.who('knight')];
    t.until('speech');
    t.use(guard, 'wardByDay', wolf);
    t.use(knight, 'duel', wolf);
    expect(t.news).toEqual([{ type: 'duel', by: t.seat(knight), target: t.seat(wolf), hit: true, held: true }, { type: 'stayed', seat: t.seat(wolf) }]);
    expect(t.view('screen').game!.seats[t.seat(wolf) - 1]).toMatchObject({ out: null, role: 'wolf' });
    t.goOn();
    expect(t.stage).toMatchObject({ kind: 'speech', start: 'again' });
    t.until('exileVote');
  });
});

it('says who is guarded and cannot be exiled, with a shield until night falls', () => {
  const t = Game.of({ wolf: 2, awakenedGuard: 1, villager: 6 });
  const [guard, villager] = [t.who('awakenedGuard'), t.who('villager')];
  t.until('speech');
  t.use(guard, 'wardByDay', villager);
  t.vote(villager);
  t.goOn();
  expect(t.news).toMatchObject([{ type: 'exileVote' }, { type: 'exileHeld', seat: t.seat(villager) }]);
  expect(dayTexts.zh.news(t.news[1]!)).toBe(`${t.seat(villager)} 号被守护，免疫放逐。平安日。`);
  expect(t.view('screen').game!.votes.at(-1)).toMatchObject({ type: 'exileVote', held: true });
  for (const x of ['screen', ...t.tokens]) expect(t.view(x).game!.seats[t.seat(villager) - 1]).toMatchObject({ out: null, shielded: true });
  t.until('speech');
  expect(t.view('screen').game!.seats[t.seat(villager) - 1]!.shielded).toBeUndefined();
});

it('asks everyone who has just left about a skill, and nobody else', () => {
  const t = Game.of({ wolf: 2, hunter: 1, villager: 6 });
  const villager = t.who('villager');
  t.until('speech');
  t.vote(villager);
  t.until('exit');
  expect(t.tokens.filter((x) => t.day(x).asked)).toEqual([villager]);
});

it('says that whoever is guarded by day survives a shot', () => {
  const t = Game.of({ wolf: 2, awakenedGuard: 1, hunter: 1, villager: 5 });
  const [guard, hunter, villager] = [t.who('awakenedGuard'), t.who('hunter'), t.who('villager')];
  t.until('speech');
  t.use(guard, 'wardByDay', villager);
  t.vote(hunter);
  t.until('exit');
  t.use(hunter, 'shoot', villager);
  expect(t.news).toEqual([{ type: 'shoot', by: t.seat(hunter), target: t.seat(villager) }, { type: 'stayed', seat: t.seat(villager) }]);
  t.until('lastWords');
  expect(t.stage).toMatchObject({ seats: [t.seat(hunter)] });
});

describe('the Pufferfish', () => {
  const cast = { wolf: 2, pufferfish: 1, seer: 1, crow: 1, villager: 6 };
  it('takes everyone who voted for it before night falls, even when exiled', () => {
    const t = Game.of(cast);
    const [fish, ...voters] = [t.who('pufferfish'), ...t.many('villager').slice(0, 3)];
    t.vote(fish!, voters);
    t.until('dusk');
    expect(t.words).toBe('天黑前，要用技能吗？');
    expect(t.isOut(fish!)).toBe('exile');
    expect(t.skills(fish!)).toEqual(['sting']);
    expect(t.skills(voters[0]!)).toEqual([]);
    t.use(fish!, 'sting');
    expect(t.news).toEqual([{ type: 'sting', seat: t.seat(fish!), targets: voters.map(t.seat).sort((a, b) => a - b) }]);
    for (const x of voters) expect(t.isOut(x)).toBe('taken');
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: [t.seat(fish!), ...voters.map(t.seat).sort((a, b) => a - b)] });
    // Everybody knows that it is out, so nobody is asked again.
    t.until('night');
    t.stages.length = 0;
    t.vote(t.who('wolf'));
    t.goOn();
    t.until('night');
    expect(t.stages).not.toContain('dusk');
  });

  it('is asked every day, and nobody is when nobody was voted for', () => {
    const t = Game.of(cast);
    t.vote(t.who('villager'));
    t.goOn();
    t.until('night');
    expect(t.stages).toContain('dusk');
    t.stages.length = 0;
    t.until('exileVote').goOn();
    t.until('night');
    expect(t.stages).not.toContain('dusk');
  });
});

describe('the White Cat', () => {
  it('turns the card over at daybreak, talks, and leaves before the vote with last words', () => {
    const t = Game.of({ wolf: 2, whiteCat: 1, seer: 1, villager: 5 });
    const cat = t.who('whiteCat');
    t.kill(cat);
    t.until('speech');
    expect(t.told.filter((e) => e.type !== 'signup' && e.type !== 'badgeLost')).toEqual([{ type: 'nightDeaths', seats: [] }, { type: 'catRevealed', seat: t.seat(cat) }]);
    expect(t.view('screen').game!.seats[t.seat(cat) - 1]).toMatchObject({ out: null, role: 'whiteCat' });
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: [t.seat(cat)] });
    expect(t.told).toContainEqual({ type: 'catLeaves', seat: t.seat(cat) });
    expect(t.isOut(cat)).toBe('late');
    t.until('exileVote');
    const { voters, candidates } = t.stage as { voters: number[]; candidates: number[] };
    expect([...voters, ...candidates]).not.toContain(t.seat(cat));
  });

  it('is shot, stays, and the news says it in that order', () => {
    const t = Game.of({ wolf: 2, whiteCat: 1, hunter: 1, villager: 5 });
    const [cat, hunter] = [t.who('whiteCat'), t.who('hunter')];
    t.vote(hunter);
    t.until('exit');
    t.use(hunter, 'shoot', cat);
    expect(t.news.slice(0, 2)).toEqual([{ type: 'shoot', by: t.seat(hunter), target: t.seat(cat) }, { type: 'catRevealed', seat: t.seat(cat) }]);
  });
});

describe('the Crow', () => {
  it('adds a vote, also for somebody nobody voted for', () => {
    const t = Game.of({ wolf: 2, crow: 1, seer: 1, villager: 5 });
    const target = t.who('seer');
    t.waitFor('crow');
    t.do(t.who('crow'), { type: 'choose', skill: 'curse', targets: [t.seat(target)] });
    t.until('exileVote').goOn();
    expect(t.view('screen').game!.votes.at(-1)!.rows).toEqual([{ target: t.seat(target), voters: [], score: 1, extra: 1 }]);
    expect(t.news.at(-1)).toEqual({ type: 'exiled', seat: t.seat(target) });
    expect(dayTexts.zh.news(t.news[0]!)).toBe('');
  });
});

describe('checks that send somebody away', () => {
  it('only do so from the second night on, and the phone shows the exact role', () => {
    const t = Game.of({ wolf: 1, wolfWitch: 1, pureLady: 1, seer: 1, villager: 6 });
    const [lady, witch] = [t.who('pureLady'), t.who('wolfWitch')];
    for (const night of [1, 2]) {
      t.waitFor('wolfWitch');
      expect(t.turn(witch)!.skills[0]!.seats).not.toContain(t.seat(t.who('wolf')));
      if (night === 1) t.use(witch, 'check', lady);
      t.waitFor('pureLady');
      t.use(lady, 'check', witch);
      expect(t.turn(lady)!.checked!.at(-1)).toEqual({ seat: t.seat(witch), result: 'wolfWitch' });
      if (night === 1) {
        t.until('speech');
        expect([lady, witch].map(t.isOut)).toEqual([null, null]);
        t.until('night');
      }
    }
    t.until('speech');
    expect([lady, witch].map(t.isOut)).toEqual([null, 'night']);
  });
});

describe('the Cursed Fox', () => {
  it('wins alone when it is still in, and stands apart on the lists', () => {
    const t = Game.of({ wolf: 1, curseFox: 1, seer: 1, villager: 3 });
    expect(findBoard(t.s.board)!.name).toEqual({ zh: '自定义 1 狼 1 神 3 民 1 第三方', en: 'Custom: 1 wolf, 1 special, 3 villagers, 1 on no side' });
    const fox = t.who('curseFox');
    t.vote(t.who('wolf'));
    t.until('over');
    expect(t.stage).toMatchObject({ winner: 'fox', winners: [t.seat(fox)] });
    expect(dayTexts.zh.heading(t.stage as DayStage).title).toBe('咒狐胜利');
  });

  it('is out after a check, as good', () => {
    const t = Game.of({ wolf: 1, curseFox: 1, seer: 1, villager: 3 });
    t.waitFor('seer');
    t.use(t.who('seer'), 'check', t.who('curseFox'));
    expect(t.turn(t.who('seer'))!.checked).toEqual([{ seat: t.no('curseFox'), result: 'good' }]);
    t.until('speech');
    expect(t.isOut(t.who('curseFox'))).toBe('night');
  });
});

describe('the Sequence Prince', () => {
  const cast = { wolf: 2, sequencePrince: 1, seer: 1, villager: 5 };
  it('undoes the first vote, speaks, and everyone votes again', () => {
    const t = Game.of(cast);
    const [prince, villager, wolf] = [t.who('sequencePrince'), t.who('villager'), t.who('wolf')];
    t.vote(villager);
    t.goOn();
    expect(t.news.map((e) => e.type)).toEqual(['exileVote']);
    t.goOn();
    expect(t.stage).toEqual({ kind: 'revote', day: 1 });
    expect(t.words).toBe('要重投吗？');
    expect(t.skills(prince)).toEqual(['rewind']);
    t.use(prince, 'rewind');
    expect(t.words).toBe(`${t.seat(prince)} 号翻牌，是定序王子。这次投票作废。`);
    expect(t.view(villager).game!.seats[t.seat(prince) - 1]!.role).toBe('sequencePrince');
    t.goOn();
    expect(t.stage).toEqual({ kind: 'plea', day: 1, seat: t.seat(prince) });
    expect(t.skills(wolf)).toEqual([]);
    expect(t.view('t1').game!.next).toBe('exileVote');
    t.goOn();
    expect(t.stage).toMatchObject({ kind: 'exileVote', round: 1 });
    t.vote(wolf);
    t.goOn();
    expect(t.news.map((e) => e.type)).toEqual(['exileVote', 'exiled']);
    expect(t.isOut(wolf)).toBe('exile');
    expect(t.isOut(villager)).toBeNull();
    expect(t.view(villager).game!.votes.filter((v) => v.type === 'exileVote').map((v) => !!v.undone)).toEqual([true, false]);
    // Everyone knows that he has had his turn.
    t.until('speech');
    t.stages.length = 0;
    t.vote(t.many('wolf')[1]!);
    t.until('over');
    expect(t.stages).not.toContain('revote');
  });

  it('gets the question every day as long as nobody can know that it is useless', () => {
    const t = Game.of(cast);
    t.vote(t.who('villager'));
    t.goOn();
    t.until('revote');
    t.until('night');
    t.kill(t.who('sequencePrince'));
    t.until('exileVote');
    t.until('revote');
  });
});

describe('the Alchemist', () => {
  const cast = { wolf: 2, alchemist: 1, knight: 1, villager: 5 };
  it('saves the victim before anything about the night is told', () => {
    const t = Game.of(cast);
    const [alchemist, victim, other] = [t.who('alchemist'), t.who('villager'), t.many('villager')[1]!];
    t.kill(victim);
    t.until('speech');
    expect(t.words).toMatch(/^发言后公布昨夜。/);
    expect(t.day(alchemist)).toMatchObject({ skills: [], knives: [t.seat(victim)] });
    for (const x of [...t.tokens, 'screen']) if (x !== alchemist) expect(JSON.stringify(t.view(x).game!.me?.day ?? {})).not.toContain('knives');
    expect(t.isOut(victim)).toBeNull();
    t.goOn();
    expect(t.stage).toEqual({ kind: 'rescue', day: 1 });
    expect(t.words).toBe('是否发动技能？');
    expect(t.skills(other)).toEqual([]);
    const before = JSON.stringify(t.view(other).game!.record);
    t.use(alchemist, 'revive', victim);
    expect(t.stage.kind).toBe('rescue');
    expect(t.day(alchemist)).toMatchObject({ skills: [], revived: t.seat(victim) });
    expect(JSON.stringify(t.view(other).game!.record)).toBe(before);
    t.goOn();
    expect(t.news).toEqual([{ type: 'nightDeaths', seats: [] }]);
    t.until('exileVote');
    expect(t.isOut(victim)).toBeNull();
    // Without the snake the next day begins with the news.
    t.until('night');
    t.until('news');
    expect(t.stage).toMatchObject({ dawn: true });
  });

  it('lets whoever left on the first night speak before the vote', () => {
    const t = Game.of(cast);
    const victim = t.who('villager');
    t.kill(victim);
    t.until('rescue').goOn();
    expect(t.news).toEqual([{ type: 'nightDeaths', seats: [t.seat(victim)] }]);
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: [t.seat(victim)] });
    t.goOn();
    expect(t.stage).toMatchObject({ kind: 'exileVote' });
    expect((t.stage as { voters: number[] }).voters).not.toContain(t.seat(victim));
  });

  it('comes first when a wolf breaks off the talk', () => {
    const t = Game.of(cast);
    const [wolf, victim, alchemist] = [t.who('wolf'), t.who('villager'), t.who('alchemist')];
    t.kill(victim);
    t.until('speech');
    t.use(wolf, 'selfDestruct');
    expect(t.stage).toEqual({ kind: 'rescue', day: 1, broke: { seat: t.seat(wolf) } });
    expect(t.words).toBe(`${t.seat(wolf)} 号自爆。是否发动技能？`);
    t.use(alchemist, 'revive', victim);
    t.goOn();
    expect(t.told.map((e) => e.type)).toContain('selfDestruct');
    t.until('night');
    expect(t.isOut(wolf)).toBe('boom');
    expect(t.isOut(victim)).toBeNull();
    expect(t.stages).not.toContain('exileVote');
  });

  it('leaves the pack three players to choose from, and chance if they do not', () => {
    const t = Game.of(cast);
    const three = [t.who('alchemist'), ...t.many('villager').slice(0, 2)];
    t.waitFor('alchemist');
    t.use(t.who('alchemist'), 'mist', ...three);
    t.waitFor('wolves');
    const wolf = t.who('wolf');
    expect(t.turn(wolf)!.mist!.toSorted()).toEqual(three.map(t.seat).toSorted());
    expect(t.turn(wolf)!.skills.find((k) => k.team)!.seats.toSorted()).toEqual(three.map(t.seat).toSorted());
    t.until('rescue');
    expect(three.map(t.seat)).toContain(t.day(t.who('alchemist')).knives![0]);
  });
});

describe('the Eclipse Consort', () => {
  it('turns poison back on the Witch, and learns of it the next night', () => {
    const t = Game.of({ wolf: 1, eclipseConsort: 1, witch: 1, guard: 1, villager: 5 });
    const [consort, witch, wolf] = [t.who('eclipseConsort'), t.who('witch'), t.who('wolf')];
    t.waitFor('eclipseConsort');
    t.use(consort, 'eclipse', wolf);
    t.waitFor('witch');
    t.use(witch, 'poison', wolf);
    t.until('speech');
    expect(t.isOut(witch)).toBe('night');
    expect(t.isOut(wolf)).toBeNull();
    t.vote(t.who('villager'));
    t.until('night');
    t.waitFor('eclipseConsort');
    expect(t.turn(consort)).toMatchObject({ skills: [], worked: true });
  });
});

describe('the Raven Claw', () => {
  it('is known to the pack, joins once two wolves are left, and claws through a guard', () => {
    const t = Game.of({ wolf: 2, ravenClaw: 1, guard: 1, seer: 1, villager: 6 });
    const [raven, guard, prey] = [t.who('ravenClaw'), t.who('guard'), t.who('villager')];
    const [first, second] = t.many('wolf') as [string, string];
    t.waitFor('wolves');
    expect(t.turn(raven)).toBeNull();
    expect(t.turn(first)).toMatchObject({ teammates: expect.not.arrayContaining([t.seat(raven)]), packRoles: { [t.seat(raven)]: 'ravenClaw' } });
    t.waitFor('ravenClaw');
    expect(t.turn(raven)).toMatchObject({ skills: [] });
    t.vote(first);
    t.until('night');
    t.waitFor('wolves');
    expect(t.turn(raven)!.teammates).toEqual(expect.arrayContaining([t.seat(second), t.seat(raven)]));
    t.waitFor('guard');
    t.use(guard, 'guard', prey);
    t.waitFor('ravenClaw');
    expect(t.turn(raven)!.skills.map((k) => k.skill)).toEqual(['ravenClaw']);
    t.use(raven, 'ravenClaw', prey);
    t.until('speech');
    expect(t.isOut(prey)).toBe('night');
  });
});

describe('the Bear', () => {
  it('is heard at daybreak before the election, and before who left that night', () => {
    const t = Game.of({ wolf: 2, bear: 1, seer: 1, villager: 5 });
    const bear = t.who('bear');
    const near = [(t.seat(bear) + 7) % 9 + 1, (t.seat(bear) % 9) + 1];
    const yes = t.many('wolf').some((x) => near.includes(t.seat(x)));
    t.kill(bear);
    t.until('signup');
    expect(t.told).toEqual([{ type: 'roar', yes }]);
    expect(t.stages).toEqual(expect.arrayContaining(['news', 'signup']));
    expect(t.stage).toMatchObject({ dawn: false });
    expect(dayTexts.zh.say({ kind: 'news', day: 1, dawn: true, events: t.told })).toBe(`天亮了，请睁眼。${yes ? '熊咆哮了' : '熊没有咆哮'}。`);
    t.until('speech');
    expect(t.told.filter((e) => e.type === 'nightDeaths')).toEqual([{ type: 'nightDeaths', seats: [t.seat(bear)] }]);
    // Nobody learns that the Bear is gone, only that there is no growl.
    t.vote(t.who('villager'));
    t.until('night');
    t.told.length = 0;
    t.until('speech');
    expect(t.told[0]).toEqual({ type: 'roar', yes: false });
  });

  it('comes first, and then everybody still looks whether they were turned', () => {
    const t = Game.of({ wolf: 1, awakenedGargoyle: 1, bear: 1, seer: 1, villager: 5 });
    t.until('signup');
    expect(t.stage).toMatchObject({ dawn: false, turns: true });
    expect(dayTexts.zh.say(t.stage as DayStage)).toBe('请看手机。要上警的请点。');
  });
});

it('the Eclipse Consort learns only the next night that a skill bounced back', () => {
  const t = Game.of({ wolf: 1, eclipseConsort: 1, guard: 1, seer: 1, villager: 5 });
  const [consort, guard, prey] = [t.who('eclipseConsort'), t.who('guard'), t.who('seer')];
  const past = () => t.view(consort).game!.me!.past.map((x) => (x.kind === 'skill' ? x.skill : x.kind));
  t.waitFor('eclipseConsort');
  t.use(consort, 'eclipse', prey);
  t.waitFor('guard');
  t.use(guard, 'guard', prey);
  t.until('speech');
  expect(past()).not.toContain('mirrored');
  t.until('night');
  expect(past()).toContain('mirrored');
});

it('any board with the new roles can be played to the end, whatever its players do', () => {
  const fresh = ['whiteWolfKing', 'awakenedWhiteWolfKing', 'wolfWitch', 'pureLady', 'awakenedGuard', 'crow', 'foxKit', 'pufferfish', 'whiteCat', 'bear', 'alpaca', 'curseFox', 'eclipseConsort', 'ravenClaw', 'sequencePrince', 'alchemist'];
  // By chance alone, somebody made to self-destruct hardly ever comes up.
  const induces = Array.from({ length: 24 }, () => ({ roles: { wolf: 1, awakenedWhiteWolfKing: 2, seer: 1, witch: 1, villager: 5 } as Record<string, number> }));
  const boards = [...customBoards(200).filter((b) => fresh.some((r) => b.roles[r])), ...induces];
  const used = new Set<string>();
  const events = new Set<string>();
  for (const [i, { roles: counts }] of boards.entries()) {
    const t = Game.of(counts, i + 1);
    const dice = { seed: i + 1 };
    const roll = (max: number) => nextRandom(dice, max);
    const over = () => (t.stage as Stage).kind === 'over';
    for (let n = 0; !over(); n++) {
      expect(n, t.s.board).toBeLessThan(2_000);
      for (const x of t.tokens) {
        if (over()) break;
        const { game } = t.view(x);
        const { me, stage } = game!;
        for (const lang of ['zh', 'en'] as const) if (stage.kind !== 'cards' && stage.kind !== 'night' && stage.kind !== 'manual') expect(`${dayTexts[lang].say(stage)} ${dayTexts[lang].heading(stage).title}`).not.toMatch(/undefined|NaN/);
        const skills = [...(me!.turn?.skills ?? []), ...(me!.day?.skills ?? [])];
        const often = stage.kind === 'speech' || stage.kind === 'exilePk' || stage.kind === 'campaign' ? 8 : 2;
        const k = skills[roll(skills.length * often || 1)];
        if (k) {
          const pool = [...k.seats];
          const targets = Array.from({ length: k.pick }, () => pool.splice(roll(pool.length), 1)[0]!);
          used.add(k.skill);
          t.do(x, { type: k.team || k.confirm ? 'move' : 'choose', skill: k.skill, targets, ...(k.choices.length && { choice: k.choices[roll(k.choices.length)] }) });
        } else if (stage.kind === 'exileVote' && stage.voters.includes(t.seat(x)) && roll(4)) t.do(x, { type: 'vote', target: stage.candidates[roll(stage.candidates.length)]! });
        else if (stage.kind === 'signup' && me!.day && !me!.day.skills.length && !game!.seats[t.seat(x) - 1]!.out && !roll(4)) t.do(x, { type: 'signup', join: true });
      }
      if (!over()) t.goOn();
    }
    for (const e of t.told) events.add(e.type);
    const end = t.stage as Extract<Stage, { kind: 'over' }>;
    const review = { board: t.s.board, winner: end.winner, events: t.s.game!.state.log, players: end.players } as unknown as Parameters<typeof linesOf>[0];
    for (const lang of ['zh', 'en'] as const) for (let d = 1; d <= t.s.game!.state.round; d++) for (const when of [{ night: d }, { day: d }]) for (const line of linesOf(review, when, lang)) expect(line.text, JSON.stringify(line)).not.toMatch(/undefined|^[a-zA-Z]+$/);
  }
  for (const skill of ['boomTake', 'induce', 'take', 'wardByDay', 'sting', 'curse', 'bewitch', 'guard', 'check', 'eclipse', 'mist', 'revive', 'rewind', 'ravenClaw']) expect(used).toContain(skill);
  // What a guard prevents comes up too rarely by chance, and has tests of its own above.
  expect([...events]).toEqual(expect.arrayContaining(['induced', 'take', 'sting', 'catRevealed', 'catLeaves', 'rewind', 'roar']));
  expect(Object.keys(roles)).toEqual(expect.arrayContaining(fresh));
}, 120_000);
