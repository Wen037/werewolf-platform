import { content, type BoardConfig, type BoardId } from '../engine/src/index.ts';
import { findBoard, isCustom } from '../shared/boards.ts';

/** The board as the engine wants it. A custom board uses the engine's usual rules for its number of players. */
export function engineBoard(id: string): BoardId | BoardConfig {
  if (!isCustom(id)) return id as BoardId;
  const { roles, guess } = findBoard(id)!;
  return { roles: Object.entries(roles).flatMap(([role, n]) => Array<string>(n).fill(role)), ...(guess && { rules: { ...content.boards.guessRoles.rules } }) };
}

export function boardConfig(id: string): BoardConfig {
  const board = engineBoard(id);
  return typeof board === 'string' ? content.boards[board] : board;
}
