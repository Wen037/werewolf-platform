import { boardProblem, canRepeat, choicesOf, customId, findBoard, PLAYERS_MAX, PLAYERS_MIN, type Board, type Mode } from '../shared/boards.ts';

/** Boards as a host might put them together: always the same ones, of every size, and every role is on one of them. */
export function customBoards(n: number, mode: Mode = 'usual'): Board[] {
  let r = 20261223;
  const below = (max: number) => (r = (r * 48271) % 2147483647) % max;
  const unused = new Set((['wolf', 'god', 'villager', 'third'] as const).flatMap((camp) => choicesOf(camp, mode)));
  const found: Board[] = [];
  const each = mode === 'two' ? 2 : 1;
  while (found.length < n || unused.size) {
    const players = PLAYERS_MIN + (found.length % (PLAYERS_MAX - PLAYERS_MIN + 1));
    const counts: Record<string, number> = { wolf: 0, villager: 0 };
    const add = (role: string) => { counts[role] = (counts[role] ?? 0) + 1; };
    const cards = players * each;
    const wolves = 1 + below(Math.ceil(players / 2) - 1);
    const special = (camp: 'wolf' | 'god' | 'villager' | 'third', max: number) => {
      const list = choicesOf(camp, mode).sort((a, b) => Number(unused.has(b)) - Number(unused.has(a)) || below(3) - 1);
      return list.slice(0, below(Math.min(max, list.length) + 1));
    };
    const picked = special('wolf', wolves);
    picked.forEach(add);
    counts.wolf = wolves - picked.length;
    // Every other board has two of the same special wolf, if it can.
    const twice = picked.find(canRepeat);
    if (twice && counts.wolf && found.length % 2) { add(twice); counts.wolf--; }
    const rest = [...special('god', cards - wolves), ...special('villager', 2), ...special('third', 1)].slice(0, cards - wolves);
    rest.forEach(add);
    counts.villager = cards - wolves - rest.length;
    const board = findBoard(customId(counts, mode))!;
    if (boardProblem(board)) continue;
    found.push(board);
    for (const role of Object.keys(board.roles)) unused.delete(role);
  }
  return found;
}
