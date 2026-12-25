import { content, engine, type GameState, type Role, type Seat } from '../engine/src/index.ts';
import { actionOf, isNightUsable, type Skill } from '../engine/src/contract/index.ts';
import type { DrawnPick } from '../shared/protocol.ts';

/** What chance picked for a player who did not choose in time. */
export type Drawn = DrawnPick & { seat: Seat; night: number };

const all: Role[] = Object.values(content.roles);
const mustUse = (k: Skill) => isNightUsable(k) && k.required;
const actions = new Set(all.flatMap((r) => Object.values(r.night).flat()).filter(mustUse).map(actionOf));
/** Whom the pack attacks if this step ended now, null for nobody. A tie is drawn from the seed in the state, so the answer stays the same until a vote changes. Missing when no pack may kill. */
export function packKillAtEnd(s: GameState): Seat | null | undefined {
  return engine.apply(s, { type: 'next' }).log.slice(s.log.length).find((e) => e.type === 'packKnife')?.target as Seat | null | undefined;
}

/** What the engine is going to pick at the end of this step. It uses the seed in the state, so it picks the same when the step really ends. */
export function drawnAtEnd(s: GameState): Drawn[] {
  const after = engine.apply(s, { type: 'next' });
  return after.log.slice(s.log.length).flatMap((e): Drawn[] => {
    // In the Alchemist's mist a lone wolf has to kill as well.
    if (e.public || !(actions.has(e.type) || e.type === 'knife') || typeof e.by !== 'number') return [];
    const targets = (e.targets as Seat[] | undefined) ?? (typeof e.target === 'number' ? [e.target] : []);
    return [{ seat: e.by, night: s.round, skill: e.type, targets, ...(typeof e.choice === 'string' && { choice: e.choice }) }];
  });
}
