import { content } from './content/index.ts';
import type { RoleName } from './content/roles.ts';
import { Engine } from './core/engine.ts';

/** 装好全部内容的引擎 */
export const engine = new Engine(content);
export const BOARDS = content.boards;
export const sideOf = (role: RoleName) => content.roles[role].camp;

export { content, Engine };
export { skillsById } from './content/skills/index.ts';
export type { BoardId } from './content/boards.ts';
export type { RoleName } from './content/roles.ts';
export type { NewGame } from './core/engine.ts';
export type { SeatScore } from './core/score-keeper.ts';
export { addLike, mvp } from './mvp.ts';
export * from './contract/index.ts';
