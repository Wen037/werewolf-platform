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

/** What a role can do on this board. Only the witch differs: 12-player boards never let her save herself, smaller ones do on the first night. */
export function skillText(role: string, board: string): Text {
  const text = roles[role]!.text;
  if (role !== 'witch') return text;
  return findBoard(board)!.players >= 12
    ? { zh: '解药、毒药各一瓶，每晚最多用一瓶。不能自救。', en: 'One antidote, one poison, one potion a night. You cannot save yourself.' }
    : { zh: '解药、毒药各一瓶，每晚最多用一瓶。只有第一夜可以自救。', en: 'One antidote, one poison, one potion a night. You can save yourself on night 1 only.' };
}
