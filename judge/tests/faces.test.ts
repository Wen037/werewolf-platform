import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { roles } from '../shared/boards.ts';
import type { SeatStatus, Stage } from '../shared/protocol.ts';
import { headOf } from '../src/art.ts';
import { Table } from './table.ts';

/** Everyone looked at their cards, and whoever wakes does what `play` says. */
function start(board: string) {
  const t = Table.start(board, 12, 7);
  const cast = Object.fromEntries(t.tokens.map((x) => [x, t.roleOf(x)]));
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  return { t, who: (role: string) => t.tokens.find((x) => cast[x] === role)! };
}
function until(t: Table, kind: Stage['kind']) {
  for (let i = 0; t.stage.kind !== kind; i++) {
    expect(i, `never got to ${kind}`).toBeLessThan(60);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
}
/** The seat as everyone sees it: the same on every phone and on the big screen. */
function seen(t: Table, token: string): SeatStatus {
  const views = [...t.tokens, 'screen'].map((x) => t.view(x).game!.seats[t.seat(token) - 1]!);
  expect(new Set(views.map((v) => JSON.stringify(v))).size).toBe(1);
  return views[0]!;
}
const shownRoles = (t: Table) => t.view('screen').game!.seats.filter((s) => s.role).map((s) => [s.seat, s.role]);
function exile(t: Table, token: string) {
  until(t, 'exileVote');
  for (const seat of (t.stage as Extract<Stage, { kind: 'exileVote' }>).voters) t.do(`t${seat}`, { type: 'vote', target: t.seat(token) });
  t.wait();
}

describe('the role shown on a seat', () => {
  it('has a picture for every role', () => {
    for (const role of Object.keys(roles)) expect(existsSync(`public${headOf(role)}`), role).toBe(true);
  });

  it('is not shown for a wolf who is exiled', () => {
    const { t, who } = start('classic');
    exile(t, who('wolf'));
    expect(seen(t, who('wolf'))).toMatchObject({ out: 'exile', role: null });
  });

  it('is only "wolf" for a self-destruct, whichever wolf it is', () => {
    const { t, who } = start('wolfKing');
    until(t, 'speech');
    t.do(who('wolfKing'), { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(seen(t, who('wolfKing'))).toMatchObject({ out: 'boom', role: 'wolf' });
  });

  it('is the Blood Moon when that wolf blows up', () => {
    const { t, who } = start('bloodMoon');
    until(t, 'speech');
    t.do(who('bloodMoon'), { type: 'move', skill: 'selfDestruct', targets: [] });
    expect(seen(t, who('bloodMoon'))).toMatchObject({ out: 'boom', role: 'bloodMoon' });
  });

  it.each([['classic', 'hunter', 'hunter'], ['merchant', 'wolfKing', 'wolfKing'], ['wolfKing', 'hunter', null], ['mirror', 'hunter', null]])('follows from a shot on %s only when one role can shoot', (board, role, shown) => {
    const { t, who } = start(board);
    const shooter = who(role);
    exile(t, shooter);
    until(t, 'exit');
    expect(seen(t, shooter).role).toBeNull();
    const target = t.tokens.find((x) => x !== shooter && !t.view('screen').game!.seats[t.seat(x) - 1]!.out)!;
    t.do(shooter, { type: 'move', skill: 'shoot', targets: [t.seat(target)] });
    expect(seen(t, shooter).role).toBe(shown);
    expect(seen(t, target)).toMatchObject({ out: 'shot', role: null });
  });

  it('is the Wolf Beauty when an exile takes somebody along, and not without', () => {
    for (const charmed of [true, false]) {
      const { t, who } = start('beauty');
      t.waitFor('wolfBeauty');
      const lover = who('villager');
      if (charmed) t.do(who('wolfBeauty'), { type: 'move', skill: 'charm', targets: [t.seat(lover)] });
      exile(t, who('wolfBeauty'));
      expect(seen(t, who('wolfBeauty'))).toMatchObject({ out: 'exile', role: charmed ? 'wolfBeauty' : null });
      expect(seen(t, lover)).toMatchObject({ out: charmed ? 'love' : null, role: null });
    }
  });

  it('stays unknown for the Wolf Beauty who dies at night, with or without her lover', () => {
    const { t, who } = start('beauty');
    t.waitFor('wolfBeauty');
    t.do(who('wolfBeauty'), { type: 'move', skill: 'charm', targets: [t.seat(who('villager'))] });
    t.waitFor('witch');
    t.do(who('witch'), { type: 'move', skill: 'poison', targets: [t.seat(who('wolfBeauty'))] });
    until(t, 'speech');
    expect(seen(t, who('wolfBeauty'))).toMatchObject({ out: 'night', role: null });
    expect(shownRoles(t)).toEqual([]);
  });

  it('is the Knight after a duel, and only "wolf" or "good" for the other player', () => {
    for (const target of ['wolfBeauty', 'villager']) {
      const { t, who } = start('beauty');
      until(t, 'speech');
      t.do(who('knight'), { type: 'move', skill: 'duel', targets: [t.seat(who(target))] });
      expect(seen(t, who('knight'))).toMatchObject({ role: 'knight', out: target === 'villager' ? 'duel' : null });
      expect(seen(t, who(target)).role).toBe(target === 'villager' ? 'good' : 'wolf');
    }
  });

  it('is the real role of whom the Detective names', () => {
    const { t, who } = start('detective');
    until(t, 'speech');
    t.do(who('detective'), { type: 'move', skill: 'investigate', targets: [] });
    expect(seen(t, who('detective')).role).toBe('detective');
    until(t, 'verdict');
    t.do(who('detective'), { type: 'move', skill: 'accuse', targets: [t.seat(who('villager'))] });
    expect(seen(t, who('villager'))).toMatchObject({ out: 'named', role: 'villager' });
  });
});
