import { describe, expect, it } from 'vitest';
import { findBoard } from '../shared/boards.ts';
import type { SpeakingFrom } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from '../src/day-text.ts';
import { boardRules, speakingRules } from '../src/guide-text.ts';
import { parseMessage } from '../worker/parse.ts';
import { rulesOf } from '../worker/room-state.ts';
import { act, Table } from './table.ts';

/** Seat 2 is the only one who runs for sheriff, and the wolves kill `victim`. With `robot`, that seat does not talk. */
function firstDay({ rule, victim, sheriff = 2, robot }: { rule?: SpeakingFrom; victim: number | null; sheriff?: number | null; robot?: number }) {
  const t = Table.start('classic', 12, 5);
  let s = act(t.s, 't1', { type: 'endGame' });
  if (rule) s = act(s, 't1', { type: 'setSpeakingFrom', rule });
  if (robot) s = act(act(s, 't1', { type: 'clearSeat', seat: robot }), 't1', { type: 'addRobot', seat: robot, lang: 'zh' });
  t.s = act(s, 't1', { type: 'start' }, 0, 5);
  t.do('t1', { type: 'nightfall' });
  t.waitFor('wolves');
  for (const x of t.tokens) if (t.s.members[x]?.seat && t.turn(x)) t.do(x, { type: 'move', skill: 'wolfVote', targets: victim ? [victim] : [] });
  while (t.stage.kind === 'night') t.wait();
  if (sheriff) t.do(`t${sheriff}`, { type: 'signup', join: true });
  while (t.stage.kind !== 'direction' && t.stage.kind !== 'speech') {
    if (t.s.game!.endsAt === null) t.do('t1', { type: 'next' });
    else t.wait();
  }
  return t;
}
const title = (t: Table) => dayTexts.zh.heading(t.stage as DayStage).sub;
const told = (t: Table, lang: 'zh' | 'en' = 'zh') => {
  const last = t.view('t1').game!.record.at(-1)!;
  return 'order' in last && dayTexts[lang].startsWith(last.order);
};

describe('where the talk starts', () => {
  it('is next to the only player who left last night, when the host picked that', () => {
    const t = firstDay({ rule: 'dead', victim: 8 });
    expect(t.stage).toMatchObject({ kind: 'direction', sheriff: 2, dead: 8, first: { clockwise: 9, counter: 7 } });
    expect(title(t)).toBe('从昨晚出局的 8 号旁边开始。死左 9 号先发言，死右 7 号先发言，警长最后。不选就随机。');
    t.do('t2', { type: 'direction', clockwise: false });
    expect(t.stage).toMatchObject({ kind: 'speech', dead: 8, order: [7, 6, 5, 4, 3, 1, 12, 11, 10, 9, 2] });
    expect(told(t)).toBe('警长选择死右，逆时针 7 号开始发言。');
    expect(told(t, 'en')).toBe('The sheriff chose. Right of seat 8, counterclockwise: seat 7 speaks first.');
  });

  it('is next to the sheriff otherwise', () => {
    for (const [rule, victim] of [[undefined, 8], ['sheriff', 8], ['dead', null]] as const) {
      const t = firstDay({ rule, victim });
      expect(t.stage).toMatchObject({ kind: 'direction', first: { clockwise: 3, counter: 1 } });
      expect(t.stage).not.toHaveProperty('dead');
      t.do('t2', { type: 'direction', clockwise: true });
      expect(told(t)).toBe('警长选择警左，顺时针 3 号开始发言。');
    }
  });

  it('is drawn without a sheriff', () => {
    const t = firstDay({ rule: 'dead', victim: 8, sheriff: null });
    const { clockwise } = t.stage as { clockwise: boolean };
    expect(t.stage).toMatchObject({ kind: 'speech', dead: 8 });
    expect(told(t)).toBe(clockwise ? '没有警长，随机死左，顺时针 9 号开始发言。' : '没有警长，随机死右，逆时针 7 号开始发言。');
  });

  it('passes over a robot next to the player who left, and over the sheriff after it', () => {
    const t = firstDay({ rule: 'dead', victim: 12, sheriff: 2, robot: 1 });
    expect(t.stage).toMatchObject({ kind: 'direction', first: { clockwise: 3, counter: 11 } });
    t.do('t2', { type: 'direction', clockwise: true });
    expect((t.stage as { order: number[] }).order).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 2]);
  });
});

describe('the setting', () => {
  it('is changed by the host only, before the game only, and everyone sees it', () => {
    const t = Table.start('classic', 12, 5);
    expect(() => t.do('t1', { type: 'setSpeakingFrom', rule: 'dead' })).toThrow('gameOn');
    t.do('t1', { type: 'endGame' });
    expect(t.view('t2').speakingFrom).toBe('sheriff');
    expect(() => t.do('t2', { type: 'setSpeakingFrom', rule: 'dead' })).toThrow('notHost');
    t.do('t1', { type: 'setSpeakingFrom', rule: 'dead' });
    expect(t.view('t2').speakingFrom).toBe('dead');
    expect(() => parseMessage('{"type":"setSpeakingFrom","rule":"x"}')).toThrow('badRequest');
    expect(parseMessage('{"type":"setSpeakingFrom","rule":"dead"}')).toMatchObject({ rule: 'dead' });
  });

  it('counts only on boards with a sheriff, and is in the guide', () => {
    const { s } = Table.start('classic', 12, 5);
    expect(rulesOf({ ...s, speakingFrom: 'dead' })).toEqual({ speakingFrom: 'dead' });
    expect(rulesOf({ ...s, board: 'guessRoles', speakingFrom: 'dead' })).toEqual({});
    const guide = (id: string) => boardRules(findBoard(id)!, { wolfGuard: 'blocks', speakingFrom: 'dead' }).map((x) => x.text.zh).join();
    expect(guide('classic')).toContain(speakingRules.dead.text.zh);
    expect(guide('guessRoles')).not.toContain('死左');
  });
});
