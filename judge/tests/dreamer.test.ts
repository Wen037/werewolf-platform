import { describe, expect, it } from 'vitest';
import { dayTexts } from '../src/day-text.ts';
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

  it('tells a Hunter or Wolf King who cannot shoot that it was poison or a dream, never which', () => {
    for (const role of ['hunter', 'wolfKing']) {
      const seen = ['dream', 'poison'].map((way) => {
        const t = begin();
        const shooter = t.who(role);
        for (const night of [1, 2]) {
          toDreamer(t, night);
          dream(t, t.who('dreamer'), t.seat(way === 'dream' ? shooter : t.who(night === 1 ? 'seer' : 'villager')));
        }
        t.waitFor('witch');
        if (way === 'poison') t.do(t.who('witch'), { type: 'move', skill: 'poison', targets: [t.seat(shooter)] });
        while (t.stage.kind !== 'exit') t.wait();
        expect(JSON.stringify(t.view(shooter))).not.toMatch(/dreamed|sleeper|"poison"/);
        return t.view(shooter).game!.me!.day!;
      });
      expect(seen[0]).toMatchObject({ skills: [], blocked: ['poisonOrDream'] });
      expect(seen[1]).toEqual(seen[0]);
    }
  });
});

describe('the words for a shooter who cannot shoot', () => {
  it.each([
    [['poisonOrDream'], '你被毒或被梦亡，无法发动技能。', 'You were poisoned or lost to a dream, so you cannot use your skill.'],
    [['poison'], '你被毒，无法发动技能。', 'You were poisoned, so you cannot use your skill.'],
    [['sealed', 'poison'], '你被恐惧、被毒，无法发动技能。', 'You were blocked by the Nightmare and were poisoned, so you cannot use your skill.'],
    [['duel'], '你被骑士决斗，无法发动技能。', 'You lost to the Knight in a duel, so you cannot use your skill.'],
    [['accused'], '这样出局，无法发动技能。', 'You cannot use your skill when you leave this way.'],
  ])('%j', (causes, zh, en) => {
    expect([dayTexts.zh.blocked(causes), dayTexts.en.blocked(causes)]).toEqual([zh, en]);
  });
});
