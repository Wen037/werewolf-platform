import { describe, expect, it } from 'vitest';
import { engine, type GameState } from '../engine/src/index.ts';
import { customId, roles } from '../shared/boards.ts';
import type { Stage } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { decided, idle } from '../worker/short-night.ts';
import { Table } from './table.ts';

class Game extends Table {
  /** The steps of each night, as they were called. */
  readonly called: Record<number, string[]> = {};
  static of(board: string, players: number, seed = 7) {
    const t = new Game(Table.start(board, players, seed).s);
    t.do('t1', { type: 'nightfall' });
    return t;
  }
  isOut = (token: string) => this.view('screen').game!.seats[this.seat(token) - 1]!.out !== null;
  living = (role: string) => this.tokens.filter((x) => this.cast[x] === role && !this.isOut(x));
  readonly cast = Object.fromEntries(this.tokens.map((x) => [x, this.roleOf(x)]));
  use = (token: string, skill: string, ...targets: string[]) => this.do(token, { type: 'move', skill, targets: targets.map(this.seat) });
  /** Every wolf at the table votes for this player. */
  kill(victim: string) {
    for (const x of this.tokens) if (this.turn(x)?.votes) this.use(x, 'wolfVote', victim);
  }
  goOn() {
    if (this.stage.kind === 'night' && this.stage.part === 'act') {
      const { night, step } = this.stage;
      (this.called[night] ??= []).push(step);
    }
    if (this.s.game!.endsAt === null) this.do('t1', { type: 'next' });
    else this.wait();
  }
  until(kind: Stage['kind'], step?: string) {
    for (let i = 0; this.stage.kind !== kind || (step && (this.stage as { step?: string }).step !== step); i++) {
      if (i > 200) throw new Error(`never came to ${step ?? kind}`);
      this.goOn();
    }
    return this;
  }
  /** The living vote this player out. */
  exile(token: string) {
    this.until('exileVote');
    for (const x of this.tokens) if (!this.isOut(x)) this.do(x, { type: 'vote', target: this.seat(token) });
    this.until('news');
    return this.until('night');
  }
  accuse(token: string) {
    this.until('speech');
    this.use(this.who('detective'), 'investigate');
    this.until('verdict');
    this.use(this.who('detective'), 'accuse', token);
  }
  get events() {
    return (this.stage as Extract<Stage, { kind: 'news' }>).events;
  }
  get words() {
    return dayTexts.zh.say(this.stage as DayStage);
  }
  steps(night: number) {
    while (!this.called[night] || this.stage.kind === 'night') this.goOn();
    return this.called[night];
  }
}

describe('the detective', () => {
  it('waits until the sheriff has picked the order, which then stays', () => {
    const t = Game.of('detective', 12);
    const [detective, sheriff] = [t.who('detective'), t.living('villager')[0]!];
    t.until('signup').do(sheriff, { type: 'signup', join: true });
    t.until('direction');
    expect(t.view(detective).game!.me!.day!.skills).toEqual([]);
    expect(() => t.use(detective, 'investigate')).toThrow('refused');
    t.do(sheriff, { type: 'direction', clockwise: false });
    const { order } = t.stage as Extract<Stage, { kind: 'speech' }>;
    t.use(detective, 'investigate');
    const seen: string[] = [];
    while (t.stage.kind !== 'verdict') {
      seen.push(t.stage.kind);
      if (t.stage.kind === 'speech') expect(t.stage).toMatchObject({ order, clockwise: false, start: 'again' });
      t.goOn();
    }
    expect(seen).toEqual(['news', 'speech']);
    expect(t.view('screen').game!.sheriff).toBe(t.seat(detective));
  });

  it('names a player, who is said to be dead in one line and has last words', () => {
    const t = Game.of('detective', 12);
    const witch = t.who('witch');
    t.accuse(witch);
    expect(t.events).toEqual([{ type: 'revealed', seat: t.seat(witch), role: 'witch', dead: true }]);
    expect(t.words).toBe(`${t.seat(witch)} 号翻牌为女巫，死亡。`);
    t.until('lastWords');
    expect(t.words).toBe(`请 ${t.seat(witch)} 号发表遗言。`);
    // Everyone saw the witch's card, so nobody calls the witch any more.
    expect(t.steps(2)).toEqual(['guard', 'wolves', 'phantomKing', 'dog']);
    expect(t.steps(3)).toEqual(['guard', 'wolves', 'phantomKing']);
  });

  it('gives the dog nothing to do without a name, and the dog is not called', () => {
    const t = Game.of('detective', 12);
    expect(t.steps(1)).toEqual(['guard', 'wolves', 'phantomKing', 'witch']);
    expect(t.steps(2)).toEqual(['guard', 'wolves', 'phantomKing', 'witch']);
  });

  it('is told in vain to name a shielded wolf, whose shield is then known to be used', () => {
    const t = Game.of('detective', 12);
    const king = t.who('phantomKing');
    t.until('night', 'phantomKing').use(king, 'cloak');
    t.accuse(king);
    expect(t.isOut(king)).toBe(false);
    expect(t.steps(2)).toEqual(['guard', 'wolves', 'witch']);
  });
});

describe('last words by day', () => {
  it('go to the lover of the Wolf Beauty too', () => {
    const t = Game.of('beauty', 12);
    const [beauty, lover] = [t.who('wolfBeauty'), t.living('villager')[0]!];
    t.until('night', 'wolfBeauty').use(beauty, 'charm', lover);
    t.until('exileVote');
    for (const x of t.tokens) t.do(x, { type: 'vote', target: t.seat(beauty) });
    t.until('lastWords');
    expect(t.stage).toMatchObject({ seats: [beauty, lover].map(t.seat) });
    // Everyone could tell who the Wolf Beauty was.
    expect(t.steps(2)).toEqual(['guard', 'wolves', 'witch', 'seer']);
  });

  it('go to whoever leaves with a player who is shot', () => {
    const t = Game.of(customId({ wolf: 2, wolfBeauty: 1, hunter: 1, seer: 1, guard: 1, villager: 6 }), 12);
    const [beauty, lover, hunter] = [t.who('wolfBeauty'), t.living('villager')[0]!, t.who('hunter')];
    t.until('night', 'wolfBeauty').use(beauty, 'charm', lover);
    t.until('exileVote');
    for (const x of t.tokens) t.do(x, { type: 'vote', target: t.seat(hunter) });
    t.until('exit').use(hunter, 'shoot', beauty);
    t.until('lastWords');
    expect((t.stage as { seats: number[] }).seats).toEqual([hunter, beauty, lover].map(t.seat));
  });
});

describe('the end of last words', () => {
  it('is up to the player, also for a wolf that everyone knows of', () => {
    const t = Game.of('detective', 12);
    const wolf = t.living('wolf')[0]!;
    t.accuse(wolf);
    t.until('lastWords');
    expect(t.stage).toMatchObject({ kind: 'lastWords', seats: [t.seat(wolf)] });
    expect(t.s.game!.endsAt).toBeNull();
    expect(() => t.do(t.tokens.find((x) => x !== wolf)!, { type: 'endWords' })).toThrow('notNow');
    t.do(wolf, { type: 'endWords' });
    expect(t.stage.kind).not.toBe('lastWords');
    expect(() => t.do(wolf, { type: 'endWords' })).toThrow('notNow');
  });

  it('comes when all of them are done, or when the host goes on', () => {
    for (const host of [true, false]) {
      const t = Game.of('beauty', 12);
      const [beauty, lover] = [t.who('wolfBeauty'), t.living('villager')[0]!];
      t.until('night', 'wolfBeauty').use(beauty, 'charm', lover);
      t.until('exileVote');
      for (const x of t.tokens) t.do(x, { type: 'vote', target: t.seat(beauty) });
      t.until('lastWords');
      const { at } = t.view(lover).game!;
      t.do(lover, { type: 'endWords' });
      expect(t.stage).toMatchObject({ kind: 'lastWords', seats: [t.seat(beauty)] });
      // Still the same moment, so the judge does not ask again.
      expect(t.view(lover).game!.at).toBe(at);
      if (host) t.do('t1', { type: 'next' });
      else t.do(beauty, { type: 'endWords' });
      expect(t.stage).toMatchObject({ kind: 'night', night: 2 });
    }
  });
});

describe('steps that everyone knows to be idle', () => {
  it('leaves out the hunter who shot, but not one who was only exiled', () => {
    for (const shoots of [true, false]) {
      const t = Game.of('classic', 12);
      const hunter = t.who('hunter');
      t.until('exileVote');
      for (const x of t.tokens) t.do(x, { type: 'vote', target: t.seat(hunter) });
      t.until('exit');
      if (shoots) t.use(hunter, 'shoot', t.living('wolf')[0]!);
      expect(t.steps(2)!.includes('hunter')).toBe(!shoots);
    }
  });

  it('calls the gravekeeper only after an exile', () => {
    const t = Game.of('gargoyle', 12);
    expect(t.steps(2)).not.toContain('gravekeeper');
    t.exile(t.living('wolf')[0]!);
    expect(t.steps(3)).toContain('gravekeeper');
  });

  it('leaves out the dance once everyone must have danced', () => {
    const t = Game.of(customId({ wolf: 1, masker: 1, dancer: 1, seer: 1, villager: 4 }), 8);
    const { state } = t.s.game!;
    expect([2, 3, 4].map((n) => idle(state, 'dancer', n))).toEqual([false, false, true]);
    expect(idle(state, 'masker', 4)).toBe(true);
    // The Nightmare can stop a dance in secret, so nobody can count.
    const other = Game.of(customId({ wolf: 1, masker: 1, nightmare: 1, dancer: 1, seer: 1, villager: 4 }), 9);
    expect(idle(other.s.game!.state, 'dancer', 5)).toBe(false);
  });

  it('depends on nothing secret: the same public events with other cards give the same steps', () => {
    const t = Game.of('detective', 12).until('speech') as Game;
    const { state } = t.s.game!;
    const swapped = structuredClone(state) as GameState;
    // Seats 1 and 2 change their cards, and somebody is dead without an announcement.
    const [a, b] = swapped.players as [GameState['players'][number], GameState['players'][number]];
    [a.role, b.role, a.cards, b.cards] = [b.role, a.role, b.cards, a.cards];
    swapped.players[4]!.alive = false;
    for (const step of state.steps) expect(idle(swapped, step, 2)).toBe(idle(state, step, 2));
  });
});

describe('a night that decides the game', () => {
  const small = customId({ wolf: 2, bloodMoon: 1, seer: 1, witch: 1, witcher: 1, guard: 1, villager: 2 });
  /** Night 2, in which the pack kills the last villager. */
  function last(before: (t: Game) => void = () => {}) {
    const t = Game.of(small, 9);
    const [first, second] = t.living('villager') as [string, string];
    before(t);
    t.exile(first).until('night', 'wolves');
    t.kill(second);
    return { t, second };
  }
  const items = (t: Game, token: string) => (t.stage as Extract<Stage, { kind: 'over' }>).players.find((p) => p.seat === t.seat(token))!.items.map((i) => i.key);

  it('still calls the witch and the demon hunter, then says at once who won', () => {
    const { t, second } = last();
    const [witch, witcher, wolf] = [t.who('witch'), t.who('witcher'), t.living('wolf')[0]!];
    t.until('night', 'witch').use(witch, 'poison', wolf);
    t.until('night', 'witcher').use(witcher, 'hunt', t.who('seer'));
    expect(t.stage).toMatchObject({ part: 'act' });
    t.goOn();
    expect(t.stage).toMatchObject({ part: 'close', step: 'witcher' });
    t.goOn();
    expect(t.stage).toMatchObject({ kind: 'over', winner: 'wolf', dawn: true });
    expect(t.called[2]).toEqual(['guard', 'wolves', 'witch', 'witcher']);
    expect(t.words).toMatch(/^天亮了，请睁眼。昨晚 .*玩家出局。游戏结束，狼人/);
    expect(items(t, witch)).toContain('skillGood');
    expect(items(t, witcher)).toContain('skillBad');
    expect(t.isOut(second)).toBe(true);
  });

  it('takes points for the wrong poison', () => {
    const { t } = last();
    t.until('night', 'witch').use(t.who('witch'), 'poison', t.who('seer'));
    t.until('over');
    expect(items(t, t.who('witch'))).toContain('skillBad');
  });

  it('goes on as usual when the witch saves the victim', () => {
    const { t, second } = last();
    t.until('night', 'witch').use(t.who('witch'), 'save', second);
    t.until('speech');
    expect(t.called[2]).toEqual(['guard', 'wolves', 'witch', 'witcher', 'seer']);
    expect(t.isOut(second)).toBe(false);
  });

  it('leaves out who is dead or has no skill left, once nothing can change the result', () => {
    const { t } = last((g) => {
      const witch = g.who('witch');
      g.until('night', 'wolves');
      g.kill(g.living('villager')[1]!);
      g.until('night', 'witch').use(witch, 'save', g.living('villager')[1]!);
    });
    // The antidote is gone, but the poison is not.
    expect(decided(engine.apply(t.s.game!.state, { type: 'next' }))).toBe(true);
    t.until('over');
    expect(t.called[2]).toEqual(['guard', 'wolves', 'witch', 'witcher']);
  });

  it('calls everyone while the witch could still save, so that no gap tells who is dead', () => {
    const board = customId({ wolf: 2, wolfBeauty: 1, seer: 1, witch: 1, guard: 1, knight: 1, villager: 2 });
    const t = Game.of(board, 9);
    const [first, second] = t.living('villager') as [string, string];
    // The Wolf Beauty dies at night, and nobody at the table knows whose card it was.
    t.until('night', 'witch').use(t.who('witch'), 'poison', t.who('wolfBeauty'));
    t.exile(first).until('night', 'wolves');
    t.kill(second);
    t.until('over');
    expect(t.called[2]).toEqual(['guard', 'wolves', 'wolfBeauty', 'witch']);
  });

  it('goes on with everyone and the election in the first night, and only then says who won', () => {
    const t = Game.of(customId({ wolf: 2, seer: 1, hunter: 1, villager: 1, guard: 1 }), 6);
    expect(roles[t.cast[t.who('villager')]!]!.camp).toBe('villager');
    t.until('night', 'wolves');
    t.kill(t.who('villager'));
    t.until('signup');
    expect(t.called[1]).toEqual(['guard', 'wolves', 'hunter', 'seer']);
    for (const x of t.tokens) expect(t.view(x).game!.seats.every((s) => !s.out)).toBe(true);
    t.until('over');
    expect(t.stage).toMatchObject({ kind: 'over', day: 1, winner: 'wolf' });
  });
});
