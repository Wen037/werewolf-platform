import type { RecordEntry } from '../shared/protocol.ts';
import type { DayStage } from './day.ts';
import type { Game } from './game.ts';

/** The judge has just said that somebody could not be sent away, so the talk goes on where it was. */
export const goesOn = ({ stage }: Game): boolean => stage.kind === 'news' && stage.events.length > 0 && stage.events.every((e) => e.type === 'boomFailed' || e.type === 'induceFailed' || (e.type === 'duel' ? !!e.held : e.type === 'stayed'));

/** What a stage tells everyone by opening. A stage that goes on after a break tells nothing new. */
export function opening(g: Game, stage: DayStage): RecordEntry[] {
  const { day } = stage;
  if (goesOn(g)) return [];
  if (stage.kind === 'exilePk') return [{ day, tied: stage.tied }];
  if (stage.kind === 'speech') return stage.start === 'again' ? [] : [{ day, order: { first: stage.order[0]!, clockwise: stage.clockwise, start: stage.start, ...(stage.dead !== undefined && { dead: stage.dead }) } }];
  if (stage.kind !== 'campaign') return [];
  if (stage.round === 2) return [{ day, tied: stage.candidates }];
  if (g.record?.some((e) => e.day === day && 'order' in e)) return [];
  return [{ day, order: { first: stage.order[0]!, clockwise: stage.clockwise, start: 'random', ...(stage.resumed && { still: stage.candidates }) } }];
}
