import boardData from './data/boards.json' with { type: 'json' };
import roleData from './data/roles.json' with { type: 'json' };

export type Lang = 'zh' | 'en';
export type Text = Record<Lang, string>;
export type Camp = 'wolf' | 'god' | 'villager';

/** Names and role counts to show. The ids are the engine's, and a test keeps the counts equal to the engine's boards. */
export interface Board {
  id: string;
  name: Text;
  players: number;
  cardsEach: number;
  roles: Record<string, number>;
}

export const boards = boardData as unknown as Board[];
export const roles = roleData as Record<string, { name: Text; camp: Camp; text: Text }>;

export const findBoard = (id: unknown) => boards.find((b) => b.id === id);

export function campCounts(board: Board): Record<Camp, number> {
  const counts = { wolf: 0, god: 0, villager: 0 };
  for (const [role, n] of Object.entries(board.roles)) counts[roles[role]!.camp] += n;
  return counts;
}
