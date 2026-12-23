import { describe, expect, it } from 'vitest';
import { roles } from '../shared/boards.ts';
import { pastLines } from '../src/past-text.ts';
import { Table } from './table.ts';

const past = (t: Table, token: string) => t.view(token).game!.me!.past;
const lines = (t: Table, token: string, lang: 'zh' | 'en' = 'zh') => pastLines(past(t, token), t.seat(token), lang).map((x) => `${x.night} ${x.text}`);
const dawn = (t: Table) => { while (t.stage.kind === 'night') t.wait(); };

describe('what a player can look up on their own card', () => {
  it('keeps the checks, the potions, the victim and the votes of the pack', () => {
    const t = Table.start('classic', 12, 7);
    const [seer, witch, hunter, villager] = ['seer', 'witch', 'hunter', 'villager'].map(t.who) as [string, string, string, string];
    const wolves = t.tokens.filter((x) => roles[t.roleOf(x)]!.camp === 'wolf');
    const [victim, wolf] = [t.seat(villager), t.seat(wolves[0]!)];
    t.do('t1', { type: 'nightfall' });
    t.waitFor('wolves');
    for (const w of wolves) t.do(w, { type: 'move', skill: 'wolfVote', targets: [victim] });
    t.waitFor('witch');
    t.do(witch, { type: 'move', skill: 'save', targets: [victim] });
    t.waitFor('seer');
    t.do(seer, { type: 'move', skill: 'check', targets: [wolf] });
    dawn(t);
    expect(lines(t, seer)).toEqual([`第 1 夜 查验 ${wolf} 号，狼人`]);
    expect(lines(t, seer, 'en')).toEqual([`Night 1 checked seat ${wolf}: a wolf`]);
    expect(lines(t, witch)).toEqual([`第 1 夜 被刀的是 ${victim} 号，用解药救 ${victim} 号`]);
    expect(lines(t, hunter)).toEqual(['第 1 夜 可以开枪']);
    expect(lines(t, wolves[0]!)[0]).toMatch(new RegExp(`^第 1 夜 狼队：.*，刀 ${victim} 号$`));
    expect(lines(t, villager)).toEqual([]);
    expect(t.view('screen').game!.me).toBeNull();
  });

  it('says when a skill was not used', () => {
    const t = Table.start('classic', 12, 7);
    t.do('t1', { type: 'nightfall' });
    dawn(t);
    expect(lines(t, t.who('seer'))).toEqual(['第 1 夜 没用技能']);
    expect(lines(t, t.who('witch'))).toEqual(['第 1 夜 没有人被刀，没用技能']);
  });

  it('says whom the Hidden Wolf became', () => {
    const t = Table.start('mirror', 12, 5);
    const wolf = t.who('hiddenWolf');
    const target = t.seat(t.who('witch'));
    t.do('t1', { type: 'nightfall' });
    t.waitFor('hiddenWolf');
    t.do(wolf, { type: 'move', skill: 'mimic', targets: [target] });
    dawn(t);
    expect(lines(t, wolf)[0]).toContain(`模仿 ${target} 号，女巫`);
  });

  it('repeats to both Seers what they were told, and never which one is false', () => {
    const t = Table.start('lampSeer', 12, 5);
    const seers = t.tokens.filter((x) => t.roleOf(x) === 'seer');
    const target = t.tokens.find((x) => !seers.includes(x))!;
    const told: Record<string, string> = {};
    t.do('t1', { type: 'nightfall' });
    for (const n of [1, 2]) {
      t.waitFor(`seer${n}`);
      const me = seers.find((x) => t.turn(x))!;
      t.do(me, { type: 'move', skill: 'check', targets: [t.seat(target)] });
      told[me] = t.turn(me)!.checked![0]!.result;
    }
    dawn(t);
    expect(new Set(Object.values(told)).size).toBe(2);
    for (const x of seers) expect(past(t, x)).toEqual([{ kind: 'skill', night: 1, skill: 'check', targets: [t.seat(target)], result: told[x] }]);
  });

  it('gives nothing away on the magician’s board: no seat but the pack hears of the knife', () => {
    const t = Table.start('magician', 12, 5);
    t.do('t1', { type: 'nightfall' });
    dawn(t);
    for (const x of t.tokens) for (const n of past(t, x)) if (n.kind === 'pack') expect(roles[t.roleOf(x)]!.camp).toBe('wolf');
  });
});
