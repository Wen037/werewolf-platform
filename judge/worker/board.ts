import { content, type BoardConfig, type BoardId } from '../engine/src/index.ts';
import { dreamsAddUp, findBoard, isCustom } from '../shared/boards.ts';

/** The board as the engine wants it. A custom board uses the engine's usual rules for its number of players. */
export function engineBoard(id: string): BoardId | BoardConfig {
  if (!isCustom(id)) return id as BoardId;
  const board = findBoard(id)!;
  const { roles, guess, cardsEach } = board;
  const { wins } = content.boards.dualIdentity;
  // With few villagers there may be cards for one Golden Baby only.
  const mustDeal = ['goldenBaby'];
  // As on the preset for six, nobody gets two wolves.
  const mustNotDeal = board.players === 6 && content.boards.dualIdentitySix.mustNotDeal;
  return { roles: Object.entries(roles).flatMap(([role, n]) => Array<string>(n).fill(role)), ...((guess || dreamsAddUp(board)) && { rules: { ...(guess && content.boards.guessRoles.rules), ...(dreamsAddUp(board) && { dreamsAddUp: true }) } }), ...(cardsEach > 1 && { cardsEach, mustDeal, ...(mustNotDeal && { mustNotDeal }), wins }) };
}

export function boardConfig(id: string): BoardConfig {
  const board = engineBoard(id);
  return typeof board === 'string' ? content.boards[board] : board;
}
