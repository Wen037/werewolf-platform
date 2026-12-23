import boardData from './data/boards.json' with { type: 'json' };
import roleData from './data/roles.json' with { type: 'json' };

export type Lang = 'zh' | 'en';
export type Text = Record<Lang, string>;
export type Camp = 'wolf' | 'god' | 'villager';

export interface Board {
  id: string;
  name: Text;
  players: number;
  roles: Record<string, number>;
}

export const boards = boardData as unknown as Board[];
export const roles = roleData as Record<string, { name: Text; camp: Camp }>;

export const findBoard = (id: unknown) => boards.find((b) => b.id === id);

export function campCounts(board: Board): Record<Camp, number> {
  const counts = { wolf: 0, god: 0, villager: 0 };
  for (const [role, n] of Object.entries(board.roles)) counts[roles[role]!.camp] += n;
  return counts;
}
