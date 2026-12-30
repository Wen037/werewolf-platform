/**
 * For a few hours the Hidden Wolf of "mechArmor" was a role of its own, `mechWolf`. Rooms and games stored then still say so.
 * Gives back the same value when there is nothing to change.
 */
export function renamed<T>(stored: T): T {
  return JSON.stringify(stored)?.includes('mechWolf') ? (walk(stored) as T) : stored;
}

/** Both were on the table. They act in the same step now, so such a game cannot go on. */
export const hadBoth = (board: string) => board.includes('hiddenWolf1') && board.includes('mechWolf1');

function walk(x: unknown): unknown {
  if (typeof x === 'string') return x === 'mechWolf' ? 'hiddenWolf' : x.startsWith('custom:') ? boardId(x) : x;
  if (Array.isArray(x)) return x.map(walk);
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([key, value]) => [key === 'mechWolf' ? 'hiddenWolf' : key, walk(value)]));
  return x;
}

/** A custom board has room for one Hidden Wolf, so a second one becomes a plain wolf. */
function boardId(id: string): string {
  if (!hadBoth(id)) return id.replace('mechWolf1', 'hiddenWolf1');
  const at = id.lastIndexOf(':') + 1;
  const [first, ...rest] = id.slice(at).split('-').filter((x) => x !== 'mechWolf1') as [string, ...string[]];
  const wolves = /^wolf(\d+)$/.exec(first)?.[1];
  return id.slice(0, at) + (wolves ? [`wolf${Number(wolves) + 1}`, ...rest] : ['wolf1', first, ...rest]).join('-');
}
