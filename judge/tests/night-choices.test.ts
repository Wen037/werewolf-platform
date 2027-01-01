import { expect, it } from 'vitest';
import type { Move, PastNote, SkillView, TurnView } from '../shared/protocol.ts';
import { canCancel, isTie, killOf, onlyLook, picksNow } from '../src/phone/night-choices.ts';

it('previews queued choices in order without changing server picks', () => {
  const picks: Move[] = [{ skill: 'knife', targets: [3] }, { skill: 'extraKnife', targets: [4] }];
  const replacement = { type: 'choose' as const, skill: 'knife', targets: [5] };
  expect(picksNow(picks, [replacement, { type: 'takeBack', skill: 'extraKnife' }])).toEqual([replacement]);
  expect(picksNow(picks, [{ type: 'takeBack' }])).toEqual([]);
  expect(picks.map(x => x.targets)).toEqual([[3], [4]]);
});

it('only counts a tie for first place, ignoring abstentions', () => {
  expect(isTie()).toBe(false);
  expect(isTie({ 1: null, 2: null })).toBe(false);
  expect(isTie({ 1: 3, 2: 4, 3: null })).toBe(true);
  expect(isTie({ 1: 3, 2: 4, 3: 5, 4: 3 })).toBe(false);
});

it('distinguishes no record, an empty kill and a chosen seat in the current night', () => {
  const note: PastNote = { kind: 'pack', night: 2, votes: {}, mates: [3] };
  expect(killOf([note], 2)).toBeUndefined();
  expect(killOf([{ ...note, target: null }], 2)).toEqual([]);
  expect(killOf([{ ...note, target: 5 }], 2)).toEqual([5]);
  expect(killOf([{ ...note, target: 5 }], 3)).toBeUndefined();
});

it('keeps both lone kills separate from other skills', () => {
  const action = (skill: string, target: number): PastNote => ({ kind: 'skill', night: 2, skill, targets: [target] });
  expect(killOf([action('check', 3), action('extraKnife', 4), action('knife', 6)], 2)).toEqual([4, 6]);
});

it('allows cancelling either knife and multi-seat choices', () => {
  const skill: SkillView = { skill: 'check', pick: 1, seats: [3], choices: [], team: false, required: true, confirm: true };
  expect(canCancel(skill)).toBe(false);
  expect(canCancel({ ...skill, pick: 2 })).toBe(true);
  for (const name of ['knife', 'extraKnife']) expect(canCancel({ ...skill, skill: name })).toBe(true);
  const turn: TurnView = { skills: [], picks: [], used: [], sealed: true, chat: null };
  expect(onlyLook(turn)).toBe(true);
  expect(onlyLook({ ...turn, skills: [skill] })).toBe(false);
  expect(onlyLook({ ...turn, sealed: false, feared: false })).toBe(true);
});
