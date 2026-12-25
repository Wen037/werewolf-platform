import { describe, expect, it } from 'vitest';
import { engine } from '../engine/src/index.ts';
import { boardProblem, boards, customId, findBoard, skillText, withGuess } from '../shared/boards.ts';
import { engineBoard } from '../worker/board.ts';
import { newRoom, viewFor } from '../worker/room-state.ts';
import { customBoards } from './custom-boards.ts';
import { act, seen } from './table.ts';

const problem = (counts: Record<string, number>) => boardProblem(findBoard(customId(counts))!);
const room = (board: string) => newRoom('4821', '375', board, 'H', '房主', 'a1');
const nine = customId({ wolf: 2, wolfKing: 1, seer: 1, witch: 1, hunter: 1, villager: 3 });

describe('custom boards', () => {
  it('are read back from their id', () => {
    expect(findBoard(nine)).toMatchObject({ id: nine, players: 9, cardsEach: 1, name: { zh: '自定义 3 狼 3 神 3 民' }, roles: { wolf: 2, wolfKing: 1, villager: 3 } });
    expect(customId({ villager: 3, hunter: 1, witch: 1, seer: 1, wolfKing: 1, wolf: 2, knight: 0 })).toBe(nine);
  });

  it.each(['custom:', 'custom:wolf', 'custom:wolf0-villager9', 'custom:nobody3-villager6', 'custom:toString3-villager6', 'custom:villager6-wolf3', 'custom:wolf3-wolf3-villager6', 'custom:wolf100-villager6'])('refuses %s', (id) => {
    expect(findBoard(id)).toBeUndefined();
    expect(() => room(id)).toThrow('badRequest');
  });

  it('says why a board cannot be played', () => {
    expect(problem({ wolf: 1, villager: 4 })).toEqual({ code: 'badPlayers' });
    expect(problem({ wolf: 6, villager: 13 })).toEqual({ code: 'badPlayers' });
    expect(problem({ wolf: 3, seer: 2, villager: 4 })).toEqual({ code: 'badRoles' });
    expect(problem({ wolf: 3, copycat: 1, villager: 5 })).toEqual({ code: 'badRoles' });
    expect(problem({ wolf: 3, villager: 3 })).toEqual({ code: 'tooManyWolves' });
    expect(problem({ gargoyle: 1, hiddenWolf: 1, seer: 1, villager: 5 })).toEqual({ code: 'noPack' });
    expect(problem({ wolf: 2, dog: 1, villager: 5 })).toEqual({ code: 'noPartner', role: 'dog' });
    expect(problem({ wolf: 2, dog: 1, detective: 1, villager: 4 })).toBeNull();
    for (const b of boards) expect(boardProblem(b)).toBeNull();
    expect(() => room(customId({ wolf: 3, villager: 3 }))).toThrow('badRequest');
  });

  it('are fine for the engine too, and the witch card says what the engine lets her do', () => {
    const words = { never: '不能自救', firstNight: '只有第一夜可以自救' };
    for (const b of customBoards(60)) {
      const board = engineBoard(b.id);
      expect(typeof board !== 'string' && engine.boardProblems(board), b.id).toEqual([]);
      expect(skillText('witch', b.id).zh, b.id).toContain(words[engine.newGame({ board, seed: 1 }).rules.witchSelfSave as keyof typeof words]);
    }
  });

  it('can be played without knowing the own role, with the roles that fit', () => {
    const id = customId({ wolf: 2, wolfKing: 1, seer: 1, guard: 1, villager: 3 }, true);
    expect(id).toBe('custom:guess:wolf2-wolfKing1-seer1-guard1-villager3');
    expect(findBoard(id)).toMatchObject({ id, players: 8, guess: true, name: { zh: '自定义谍影重重 3 狼 2 神 3 民' } });
    expect(boardProblem(findBoard(id)!)).toBeNull();
    expect(engineBoard(id)).toMatchObject({ rules: { guessRoles: true, sheriff: false, witchSelfSave: 'never' } });
    expect(skillText('seer', id).zh).toContain('具体身份');
    expect(skillText('witch', id).zh).toContain('不能自救');
    expect(boardProblem(findBoard(customId({ wolf: 3, knight: 1, villager: 5 }, true))!)).toEqual({ code: 'noGuess', role: 'knight' });
    expect(() => room(customId({ wolf: 3, knight: 1, villager: 5 }, true))).toThrow('badRequest');
  });

  it('keep their size and wolves when the way to play changes', () => {
    const mixed = findBoard(customId({ wolf: 1, nightmare: 1, wolfKing: 1, seer: 1, knight: 1, villager: 4 }))!;
    const guess = findBoard(withGuess(mixed, true))!;
    expect(guess).toMatchObject({ guess: true, players: 9, roles: { wolf: 2, wolfKing: 1, seer: 1, villager: 5 } });
    expect(guess.roles).not.toHaveProperty('knight');
    expect(withGuess(guess, false)).toBe(customId({ wolf: 2, wolfKing: 1, seer: 1, villager: 5 }));
  });

  it('can be chosen in the lobby, and then have their own seats and stages', () => {
    const s = act(room('classic'), 'H', { type: 'setBoard', board: nine });
    const view = viewFor(s, 'H', seen());
    expect(view.seats).toHaveLength(9);
    expect(view.steps).toEqual(expect.arrayContaining(['wolves', 'witch', 'hunter', 'seer', 'signup', 'exileVote']));
    expect(view.steps).not.toContain('guard');
    expect(view.steps).not.toContain('turnCheck');
    expect(() => act(s, 'H', { type: 'setBoard', board: customId({ wolf: 5, villager: 4 }) })).toThrow('badRequest');
  });
});
