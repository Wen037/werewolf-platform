import { momentOf } from './game.ts';
import type { RoomState } from './room-state.ts';

const MINUTE = 60_000;
const ROOM_MS = 180 * MINUTE;
/** There are only 9000 room numbers, so a room that nobody uses gives its number back soon. */
const EMPTY_MS = 15 * MINUTE;
/** Longer than any stage takes, even the talk of a full table. Without this, a game nobody finishes would keep its room forever. */
const STUCK_MS = 60 * MINUTE;
/** A game that the host leads at the table goes on without anyone touching the site. */
const MANUAL_MS = 240 * MINUTE;
/** Time to look at the roles and open the review when a game ends late. */
const RESULT_MS = 10 * MINUTE;

/** Notes when the room opened and when its game last went on. */
export function stamp(before: RoomState | null, next: RoomState, now: number): RoomState {
  const moved = before && momentOf(before.game) === momentOf(next.game) ? before.moved : now;
  return { ...next, opened: before?.opened ?? next.opened ?? now, moved: moved ?? now };
}

/**
 * Every room closes after three hours, but a game that is being played may finish first.
 * `empty` is since when nobody is connected.
 */
export function closesAt({ opened = 0, moved = 0, game }: RoomState, empty: number | null = null): number {
  const end = opened + ROOM_MS;
  if (!game) return empty === null ? end : Math.min(end, empty + EMPTY_MS);
  return Math.max(end, moved + (({ over: RESULT_MS, manual: MANUAL_MS } as Record<string, number>)[game.stage.kind] ?? STUCK_MS));
}
