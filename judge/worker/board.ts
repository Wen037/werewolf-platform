import { content, type BoardConfig, type BoardId } from '../engine/src/index.ts';
import { findBoard, isCustom } from '../shared/boards.ts';

/** The board as the engine wants it. A custom board uses the engine's usual rules for its number of players. */
export const engineBoard = (id: string): BoardId | BoardConfig =>
  isCustom(id) ? { roles: Object.entries(findBoard(id)!.roles).flatMap(([role, n]) => Array<string>(n).fill(role)) } : (id as BoardId);

export function boardConfig(id: string): BoardConfig {
  const board = engineBoard(id);
  return typeof board === 'string' ? content.boards[board] : board;
}
