// 测试里直接用函数名调用引擎
import { engine, type Action, type BoardConfig, type BoardId, type GameState, type NewGame } from '../src/index.ts';
export * from '../src/index.ts';
export const newGame = (o: NewGame<BoardId>) => engine.newGame(o);
export const apply = (s: GameState, a: Action) => engine.apply(s, a);
export const nightInfo = (s: GameState, seat: number) => engine.nightInfo(s, seat);
export const score = (s: GameState) => engine.score(s);
export const boardProblems = (b: BoardConfig) => engine.boardProblems(b);
