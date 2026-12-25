import { boardProblem, choicesOf, customId, findBoard, PLAYERS_MAX, PLAYERS_MIN, type Board } from '../shared/boards.ts';

/** Boards as a host might put them together: always the same ones, of every size, and every role is on one of them. */
export function customBoards(n: number): Board[] {
  let r = 20261223;
  const below = (max: number) => (r = (r * 48271) % 2147483647) % max;
  const unused = new Set((['wolf', 'god', 'villager'] as const).flatMap((camp) => choicesOf(camp)));
  const found: Board[] = [];
  while (found.length < n || unused.size) {
    const players = PLAYERS_MIN + (found.length % (PLAYERS_MAX - PLAYERS_MIN + 1));
    const counts: Record<string, number> = { wolf: 0, villager: 0 };
    const add = (role: string) => { counts[role] = (counts[role] ?? 0) + 1; };
    const wolves = 1 + below(Math.ceil(players / 2) - 1);
    const special = (camp: 'wolf' | 'god' | 'villager', max: number) => {
      const list = choicesOf(camp).sort((a, b) => Number(unused.has(b)) - Number(unused.has(a)) || below(3) - 1);
      return list.slice(0, below(Math.min(max, list.length) + 1));
    };
    const picked = special('wolf', wolves);
    picked.forEach(add);
    counts.wolf = wolves - picked.length;
    const rest = [...special('god', players - wolves), ...special('villager', 2)].slice(0, players - wolves);
    rest.forEach(add);
    counts.villager = players - wolves - rest.length;
    const board = findBoard(customId(counts))!;
    if (boardProblem(board)) continue;
    found.push(board);
    for (const role of Object.keys(board.roles)) unused.delete(role);
  }
  return found;
}
