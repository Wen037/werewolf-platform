import { expect, it } from 'vitest';
import { customId } from '../shared/boards.ts';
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
  living = (role: string) => this.tokens.filter((x) => this.roleOf(x) === role && !this.isOut(x));
  /** Kills this player if it is the pack's turn, and goes on. */
  goOn(kill?: string) {
    if (this.stage.kind === 'night' && this.stage.part === 'act') {
      const { night, step } = this.stage;
      (this.called[night] ??= []).push(step);
      if (step === 'wolves' && kill) for (const x of this.tokens) if (this.turn(x)?.votes) this.do(x, { type: 'move', skill: 'wolfVote', targets: [this.seat(kill)] });
    }
    if (this.s.game!.endsAt === null) this.do('t1', { type: 'next' });
    else this.wait();
  }
  until(kind: string, kill?: string) {
    for (let i = 0; this.stage.kind !== kind; i++) {
      if (i > 200) throw new Error(`never came to ${kind}`);
      this.goOn(kill);
    }
  }
  /** The living vote this player out. */
  exile(token: string) {
    this.until('exileVote');
    for (const x of this.tokens) if (!this.isOut(x)) this.do(x, { type: 'vote', target: this.seat(token) });
    while (this.stage.kind === 'exileVote') this.goOn();
  }
}

it('calls only the wolves in the night after the Blood Moon self-destructs, and everyone again in the next', () => {
  const t = Game.of('bloodMoon', 12);
  t.until('speech');
  t.do(t.who('bloodMoon'), { type: 'move', skill: 'selfDestruct', targets: [] });
  const [victim] = t.living('villager');
  t.until('night');
  t.until('speech', victim);
  expect(t.called[2]).toEqual(['wolves']);
  expect(t.isOut(victim!)).toBe(true);
  t.until('night');
  t.until('speech');
  expect(t.called[3]).toEqual(['wolves', 'witch', 'witcher', 'seer']);
});

it('goes to daybreak right after the wolves, without another step', () => {
  const t = Game.of('bloodMoon', 12);
  t.until('speech');
  t.do(t.who('bloodMoon'), { type: 'move', skill: 'selfDestruct', targets: [] });
  t.until('night');
  t.waitFor('wolves');
  t.wait();
  expect(t.stage).toMatchObject({ part: 'close', step: 'wolves' });
  t.wait();
  expect(t.stage).toMatchObject({ part: 'dawn' });
});

it('leaves the other wolves their own step, and nobody dances', () => {
  const t = Game.of(customId({ wolf: 1, wolfBeauty: 1, bloodMoon: 1, gargoyle: 1, masker: 1, seer: 1, guard: 1, hunter: 1, dancer: 1, villager: 5 }), 14);
  t.until('speech');
  t.do(t.who('bloodMoon'), { type: 'move', skill: 'selfDestruct', targets: [] });
  t.until('night');
  t.until('speech');
  expect(t.called[2]).toEqual(['gargoyle', 'wolves', 'wolfBeauty']);
  expect(t.tokens.filter(t.isOut)).toEqual([t.who('bloodMoon')]);
});

it('does not shorten the night after another wolf self-destructs', () => {
  const t = Game.of('bloodMoon', 12);
  t.until('speech');
  t.do(t.living('wolf')[0]!, { type: 'move', skill: 'selfDestruct', targets: [] });
  t.until('night');
  t.until('speech');
  expect(t.called[2]).toEqual(['wolves', 'witch', 'witcher', 'seer']);
});

it('lets the Blood Moon kill once more after an exile as the last wolf, while good skills work', () => {
  const t = Game.of(customId({ bloodMoon: 1, seer: 1, guard: 1, villager: 4 }), 7);
  const moon = t.who('bloodMoon');
  t.exile(moon);
  expect(t.isOut(moon)).toBe(false);
  const [victim] = t.living('villager');
  t.until('night');
  t.until('over', victim);
  expect(t.called[2]).toEqual(['guard', 'wolves', 'seer']);
  expect([moon, victim!].map(t.isOut)).toEqual([true, true]);
});
