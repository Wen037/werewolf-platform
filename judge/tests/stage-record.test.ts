import { expect, it } from 'vitest';
import type { DayStage } from '../worker/day.ts';
import { goesOn, opening } from '../worker/stage-record.ts';
import { Table } from './table.ts';

const start = () => Table.start('classic', 12, 7).s.game!;
const talk = { kind: 'speech', day: 1, order: [2, 1], clockwise: false, start: 'random' } satisfies DayStage;

it('records a new order once and does not repeat it on resuming', () => {
  const g = start();
  expect(opening(g, talk)).toEqual([{ day: 1, order: { first: 2, clockwise: false, start: 'random' } }]);
  expect(opening(g, { ...talk, start: 'again' })).toEqual([]);
  const news = { kind: 'news', day: 1, dawn: false, events: [{ type: 'boomFailed', seat: 2 }] } satisfies DayStage;
  expect(goesOn({ ...g, stage: news })).toBe(true);
  expect(opening({ ...g, stage: news }, talk)).toEqual([]);
  expect(goesOn({ ...g, stage: { ...news, events: [] } })).toBe(false);
  expect(goesOn({ ...g, stage: { ...news, events: [...news.events, { type: 'nightDeaths', seats: [1] }] } })).toBe(false);
});

it('records tied candidates in either election and avoids duplicate campaign orders', () => {
  const g = start();
  const campaign = { kind: 'campaign', day: 1, dawn: true, round: 1, resumed: true,
    order: [2, 1], clockwise: false, candidates: [1, 2], withdrawn: [] } satisfies DayStage;
  const entries = opening(g, campaign);
  expect(entries).toEqual([{ day: 1, order: { first: 2, clockwise: false, start: 'random', still: [1, 2] } }]);
  expect(opening({ ...g, record: entries }, campaign)).toEqual([]);
  const tie = [{ day: 1, tied: [1, 2] }];
  expect(opening(g, { ...campaign, round: 2 })).toEqual(tie);
  expect(opening(g, { kind: 'exilePk', day: 1, tied: [1, 2] })).toEqual(tie);
});
