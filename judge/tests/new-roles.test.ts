import { describe, expect, it } from 'vitest';
import { nextRandom } from '../engine/src/core/random.ts';
import { customId, findBoard, roles } from '../shared/boards.ts';
import type { PublicEvent, Stage } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { linesOf } from '../src/review-text.ts';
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
  it('takes somebody along with the self-destruct, and neither has last words', () => {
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
    t.until('night');
    expect(t.stages).not.toContain('lastWords');
    expect(t.told.at(-1)).toEqual({ type: 'noLastWords' });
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

describe('the Awakened White Wolf King', () => {
  const cast = { wolf: 1, awakenedWhiteWolfKing: 1, awakenedGuard: 1, witch: 1, villager: 5 };
  it('makes a player leave, who takes one along although nobody on the board can shoot', () => {
    const t = Game.of(cast);
    t.until('speech');
    const [king, witch, villager] = [t.who('awakenedWhiteWolfKing'), t.who('witch'), t.who('villager')];
    expect(t.skills(king)).toEqual(['induce']);
    t.use(king, 'induce', witch);
    expect(t.news.map((e) => e.type)).toEqual(['revealed', 'induced']);
    expect(t.isOut(witch)).toBe('boom');
    t.until('exit');
    expect(t.stage).toMatchObject({ asks: true });
    expect(t.skills(witch)).toEqual(['take']);
    t.use(witch, 'take', villager);
    expect(t.news).toEqual([{ type: 'take', by: t.seat(witch), target: t.seat(villager) }]);
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: expect.arrayContaining([t.seat(witch), t.seat(villager)]) });
    t.until('night');
    expect(t.stages).not.toContain('exileVote');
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
    expect(t.words).toBe(`诱导 ${t.seat(witch)} 号失败。`);
    t.goOn();
    expect(t.stage).toMatchObject({ kind: 'speech', start: 'again' });
    // Whoever is guarded cannot be voted out either.
    t.vote(witch);
    t.goOn();
    expect(t.news.map((e) => e.type)).toEqual(['exileVote', 'noExile']);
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
    expect(t.view('screen').game!.seats[t.seat(wolf) - 1]).toMatchObject({ out: null, role: 'wolf' });
    t.goOn();
    expect(t.stage.kind).toBe('lastCall');
    expect(t.skills(wolf)).toEqual([]);
    t.until('sheriffVote');
  });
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
    expect(t.stage).toMatchObject({ seats: [t.seat(fish!)] });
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
  it('turns the card over at daybreak and leaves after the vote', () => {
    const t = Game.of({ wolf: 2, whiteCat: 1, seer: 1, villager: 5 });
    const cat = t.who('whiteCat');
    t.kill(cat);
    t.until('speech');
    expect(t.told.filter((e) => e.type !== 'signup' && e.type !== 'badgeLost')).toEqual([{ type: 'nightDeaths', seats: [] }, { type: 'catRevealed', seat: t.seat(cat) }]);
    expect(t.view('screen').game!.seats[t.seat(cat) - 1]).toMatchObject({ out: null, role: 'whiteCat' });
    t.until('exileVote');
    expect(t.stage).toMatchObject({ voters: expect.arrayContaining([t.seat(cat)]) });
    expect((t.stage as { candidates: number[] }).candidates).not.toContain(t.seat(cat));
    t.vote(t.who('villager'));
    t.until('night');
    expect(t.told).toContainEqual({ type: 'catLeaves', seat: t.seat(cat) });
    expect(t.isOut(cat)).toBe('late');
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
      t.waitFor('pureLady');
      t.use(lady, 'check', witch);
      expect(t.turn(lady)!.checked!.at(-1)).toEqual({ seat: t.seat(witch), result: 'wolfWitch' });
      t.waitFor('wolfWitch');
      expect(t.turn(witch)!.skills[0]!.seats).not.toContain(t.seat(t.who('wolf')));
      if (night === 1) {
        t.use(witch, 'check', lady);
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

it('any board with the new roles can be played to the end, whatever its players do', () => {
  const fresh = ['whiteWolfKing', 'awakenedWhiteWolfKing', 'wolfWitch', 'pureLady', 'awakenedGuard', 'crow', 'foxKit', 'pufferfish', 'whiteCat', 'alpaca', 'curseFox'];
  const boards = customBoards(120).filter((b) => fresh.some((r) => b.roles[r]));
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
        for (const lang of ['zh', 'en'] as const) if (stage.kind !== 'cards' && stage.kind !== 'night') expect(`${dayTexts[lang].say(stage)} ${dayTexts[lang].heading(stage).title}`).not.toMatch(/undefined|NaN/);
        const skills = [...(me!.turn?.skills ?? []), ...(me!.day?.skills ?? [])];
        const often = stage.kind === 'speech' || stage.kind === 'exilePk' || stage.kind === 'campaign' ? 12 : 2;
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
  for (const skill of ['boomTake', 'induce', 'take', 'wardByDay', 'sting', 'curse', 'bewitch', 'guard', 'check']) expect(used).toContain(skill);
  // What a guard prevents comes up too rarely by chance, and has tests of its own above.
  expect([...events]).toEqual(expect.arrayContaining(['induced', 'take', 'sting', 'venom', 'catRevealed', 'catLeaves']));
  expect(Object.keys(roles)).toEqual(expect.arrayContaining(fresh));
}, 120_000);
