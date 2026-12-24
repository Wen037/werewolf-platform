import { content, engine, type GameState, type Role, type RoleName, type Seat } from '../engine/src/index.ts';
import { actionOf, isNightUsable, type Skill } from '../engine/src/contract/index.ts';
import { happens } from '../shared/steps.ts';
import { idle } from './short-night.ts';
import type { DrawnPick } from '../shared/protocol.ts';

/** What chance picked for a player who did not choose in time. */
export type Drawn = DrawnPick & { seat: Seat; night: number };

const all: Role[] = Object.values(content.roles);
const mustUse = (k: Skill) => isNightUsable(k) && k.required;
const actions = new Set(all.flatMap((r) => Object.values(r.night).flat()).filter(mustUse).map(actionOf));
/** Steps of the night in which somebody has to use a skill. */
const steps = new Set(all.flatMap((r) => Object.entries(r.night).filter(([, skills]) => skills.some(mustUse)).map(([step]) => step)));

/** Chance may have picked something in this night. Depends on what everyone knows, so it tells nobody that it did. */
export const mayDraw = (s: GameState, night: number): boolean => s.steps.some((step) => steps.has(step) && happens(step, night) && !idle(s, step, night));
export const drawsOn = (rolesOnBoard: string[]): boolean => rolesOnBoard.some((id) => Object.values(content.roles[id as RoleName].night as Role['night']).flat().some(mustUse));

/** What the engine is going to pick at the end of this step. It uses the seed in the state, so it picks the same when the step really ends. */
export function drawnAtEnd(s: GameState): Drawn[] {
  const after = engine.apply(s, { type: 'next' });
  return after.log.slice(s.log.length).flatMap((e): Drawn[] => {
    if (e.public || !actions.has(e.type) || typeof e.by !== 'number') return [];
    const targets = (e.targets as Seat[] | undefined) ?? (typeof e.target === 'number' ? [e.target] : []);
    return [{ seat: e.by, night: s.round, skill: e.type, targets, ...(typeof e.choice === 'string' && { choice: e.choice }) }];
  });
}
