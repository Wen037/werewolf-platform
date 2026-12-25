import { describe, expect, it } from 'vitest';
import { Table } from './table.ts';

function begin() {
  const t = Table.start('dreamer', 12, 3);
  for (const x of t.tokens) t.do(x, { type: 'ready' });
  return t;
}
/** Goes on until the Dreamer acts in this night, with nobody using a skill or voting. */
function toDreamer(t: Table, night: number) {
  for (let i = 0; !(t.stage.kind === 'night' && t.stage.night === night && t.stage.part === 'act' && t.stage.step === 'dreamer'); i++) {
    expect(i, 'never got there').toBeLessThan(200);
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
}
const dream = (t: Table, dreamer: string, seat: number) => t.do(dreamer, { type: 'choose', skill: 'dream', targets: [seat] });

describe('the Dreamer', () => {
  it('has to pick somebody else, and is reminded the next night of who it was', () => {
    const t = begin();
    const [dreamer, hunter] = [t.who('dreamer'), t.who('hunter')];
    toDreamer(t, 1);
    expect(t.turn(dreamer)).toMatchObject({ skills: [{ skill: 'dream', pick: 1, required: true }] });
    expect(t.turn(dreamer)!.skills[0]!.seats).not.toContain(t.seat(dreamer));
    expect(t.turn(dreamer)!.dreamt).toBeUndefined();
    dream(t, dreamer, t.seat(hunter));
    toDreamer(t, 2);
    expect(t.turn(dreamer)!.dreamt).toBe(t.seat(hunter));
    for (const x of [...t.tokens, 'screen']) if (x !== dreamer) expect(JSON.stringify(t.view(x))).not.toMatch(/dreamt|"dream"|sleeper/);
  });

  it('never tells a Hunter who sleepwalked twice why the gun does not work', () => {
    const t = begin();
    const [dreamer, hunter] = [t.who('dreamer'), t.who('hunter')];
    for (const night of [1, 2]) {
      toDreamer(t, night);
      dream(t, dreamer, t.seat(hunter));
    }
    while (t.stage.kind !== 'exit') t.wait();
    const view = t.view(hunter).game!.me!.day!;
    expect(view).toMatchObject({ skills: [], blocked: ['other'] });
    expect(JSON.stringify(t.view(hunter))).not.toMatch(/dreamed|sleeper/);
  });
});
