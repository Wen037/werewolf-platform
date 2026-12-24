import { describe, expect, it } from 'vitest';
import { boards } from '../shared/boards.ts';
import { Table } from './table.ts';

/** Plays until the night with this number is over. The pack kills a villager each night. */
function playNight(t: Game, night: number, look: () => void) {
  while (!(t.stage.kind === 'night' && t.stage.night === night)) t.goOn();
  while (t.stage.kind === 'night') {
    if (t.stage.part === 'act' && t.stage.step === 'wolves') {
      const target = t.tokens.find((x) => t.roleOf(x) === 'villager' && !t.view('screen').game!.seats[t.seat(x) - 1]!.out);
      if (target) for (const x of t.tokens) if (t.turn(x)?.votes) t.do(x, { type: 'move', skill: 'wolfVote', targets: [t.seat(target)] });
    }
    look();
    t.wait();
  }
}

class Game extends Table {
  static of(board: string, seed: number) {
    const t = new Game(Table.start(board, boards.find((b) => b.id === board)!.players, seed).s);
    t.do('t1', { type: 'nightfall' });
    return t;
  }
  /** Goes on, also where the host has to end the talk. */
  goOn() {
    if (this.s.game!.endsAt === null) this.do('t1', { type: 'next' });
    else this.wait();
  }
}
describe('the end of the night', () => {
  it.each([1, 2])('tells nobody who died before daybreak, in night %i', (night) => {
    const t = Game.of('classic', 7);
    const seen = new Set<string>();
    playNight(t, night, () => t.tokens.concat('screen').forEach((x) => seen.add(JSON.stringify(t.view(x).game!.seats))));
    expect(seen.size).toBe(1);
  });

  it.each(['classic', 'dualIdentity', 'nightmare'])('gives everyone eight seconds after the last player on %s, whatever happened', (board) => {
    const t = Game.of(board, 7);
    for (const night of [1, 2]) {
      const parts: string[] = [];
      let time = 0;
      playNight(t, night, () => {
        parts.push((t.stage as { part: string }).part);
        time = t.s.game!.endsAt! - t.now;
      });
      expect(parts.slice(-2)).toEqual(['close', 'dawn']);
      expect(parts.filter((x) => x === 'dawn')).toHaveLength(1);
      expect(time).toBe(8_000);
      expect(t.stage.kind).not.toBe('night');
    }
  });

  it('does not wait for the voice a second time', () => {
    const t = Game.of('classic', 7);
    while (!(t.stage.kind === 'night' && t.stage.part === 'dawn')) t.wait();
    t.voice = false;
    t.wait();
    expect(t.stage).toMatchObject({ kind: 'signup', dawn: true });
  });
});
