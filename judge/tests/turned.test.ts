import { describe, expect, it } from 'vitest';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { Table } from './table.ts';

describe('a player who was turned', () => {
  it('is told at dawn and from then on, and never during the night it happened', () => {
    const t = Table.start('awakenedGargoyle', 12, 3);
    const told = () => t.tokens.filter((x) => t.view(x).game!.me!.turned);
    t.do('t1', { type: 'nightfall' });
    while (t.stage.kind === 'night') {
      expect(told()).toEqual([]);
      t.wait();
    }
    expect(t.stage).toMatchObject({ kind: 'signup', dawn: true, turns: true });
    expect(dayTexts.zh.say(t.stage as DayStage)).toBe('天亮了，请看自己的手机，有没有被转化。请上警玩家点击上警。');
    const turned = told();
    expect(turned).toHaveLength(1);
    // Nobody else hears of it: not the wolf who did it, and not the big screen.
    expect(JSON.stringify(t.view('screen'))).not.toContain('"turned"');
    const night = () => t.stage.kind === 'night';
    while (!night()) {
      expect(told()).toEqual(turned);
      if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
      else t.wait();
    }
    expect(told()).toEqual(turned);
  });
});
