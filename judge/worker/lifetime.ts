import { momentOf } from './game.ts';
import type { RoomState } from './room-state.ts';

const MINUTE = 60_000;
const ROOM_MS = 180 * MINUTE;
/** Longer than any stage takes, even the talk of a full table. Without this, a game nobody finishes would keep its room forever. */
const STUCK_MS = 60 * MINUTE;
/** Time to look at the roles and open the review when a game ends late. */
const RESULT_MS = 10 * MINUTE;

/** Notes when the room opened and when its game last went on. */
export function stamp(before: RoomState | null, next: RoomState, now: number): RoomState {
  const moved = before && momentOf(before.game) === momentOf(next.game) ? before.moved : now;
  return { ...next, opened: before?.opened ?? next.opened ?? now, moved: moved ?? now };
}

/** Every room closes after three hours, but a game that is being played may finish first. */
export function closesAt({ opened = 0, moved = 0, game }: RoomState): number {
  const end = opened + ROOM_MS;
  if (!game) return end;
  return Math.max(end, moved + (game.stage.kind === 'over' ? RESULT_MS : STUCK_MS));
}
