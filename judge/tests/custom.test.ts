import { describe, expect, it } from 'vitest';
import { content, engine, type BoardConfig } from '../engine/src/index.ts';
import { boardProblem, boards, canRepeat, choicesOf, customId, findBoard, skillText, withMode } from '../shared/boards.ts';
import { engineBoard } from '../worker/board.ts';
import { addMember, newRoom, viewFor } from '../worker/room-state.ts';
import { customBoards } from './custom-boards.ts';
import { act, seen } from './table.ts';

const problem = (counts: Record<string, number>) => boardProblem(findBoard(customId(counts))!);
const room = (board: string) => newRoom('4821', '375', board, 'H', '房主', 'a1');
const nine = customId({ wolf: 2, wolfKing: 1, seer: 1, witch: 1, hunter: 1, villager: 3 });

describe('custom boards', () => {
  it('uses the current board for the seat count, watcher status and timers', () => {
    const full = Array.from({ length: 9 }, (_, i) => i + 1).reduce((s, seat) => {
      const token = 't' + seat;
      return act(addMember(s, token, 'player', token, 'a1'), token, { type: 'sit', seat });
    }, addMember(room(nine), 'viewer', 'player', 'Viewer', 'a2'));
    const view = viewFor(full, 'viewer', seen());
    expect(view.me.watching).toBe(true);
    expect(view.seats).toHaveLength(9);
    expect(view.steps).toContain('witch');
    const changed = act(full, 'H', { type: 'setBoard', board: customId({ wolf: 4, seer: 1, hunter: 1, guard: 1, villager: 5 }) });
    const next = viewFor(changed, 'viewer', seen());
    expect(next.me.watching).toBe(false);
    expect(next.seats).toHaveLength(12);
    expect(next.steps).toContain('guard');
    expect(next.seconds).not.toHaveProperty('witch');
  });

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

  it('may have several of the same special wolf, but not of one that would break a rule', () => {
    const id = customId({ wolf: 1, whiteWolfKing: 2, seer: 1, witch: 1, hunter: 1, villager: 3 });
    expect(findBoard(id)).toMatchObject({ id, players: 9, name: { zh: '自定义 3 狼 3 神 3 民' } });
    expect(boardProblem(findBoard(id)!)).toBeNull();
    // In every way to play, as far as the role fits there. Going there and back keeps the number of wolves.
    for (const mode of ['usual', 'guess', 'two'] as const) {
      for (const role of choicesOf('wolf', mode)) {
        const board = findBoard(customId({ wolf: 1, [role]: 2, villager: mode === 'two' ? 15 : 6 }, mode))!;
        expect(boardProblem(board)?.code, `${mode} ${role}`).toBe(canRepeat(role) ? undefined : 'badRoles');
      }
    }
    expect(findBoard(withMode(findBoard(id)!, 'two'))!.roles).toMatchObject({ wolf: 2, wolfKing: 1 });
    for (const role of ['nightmare', 'awakenedGargoyle', 'gargoyle', 'hiddenWolf', 'armorWolf', 'masker', 'ravenClaw', 'lurkingWolf', 'seer']) expect(canRepeat(role), role).toBe(false);
  });

  it('are fine for the engine too, and the witch card says what the engine lets her do', () => {
    const words = { never: '不能自救', firstNight: '只有第一夜可以自救' };
    for (const b of [...customBoards(60), ...customBoards(60, 'two')]) {
      const board = engineBoard(b.id);
      expect(typeof board !== 'string' && engine.boardProblems(board), b.id).toEqual([]);
      expect(skillText('witch', b.id).zh, b.id).toContain(words[engine.newGame({ board, seed: 1 }).rules.witchSelfSave as keyof typeof words]);
    }
  });

  it('can be played without knowing the own role, with the roles that fit', () => {
    const id = customId({ wolf: 2, wolfKing: 1, seer: 1, guard: 1, villager: 3 }, 'guess');
    expect(id).toBe('custom:guess:wolf2-wolfKing1-seer1-guard1-villager3');
    expect(findBoard(id)).toMatchObject({ id, players: 8, guess: true, name: { zh: '自定义谍影重重 3 狼 2 神 3 民' } });
    expect(boardProblem(findBoard(id)!)).toBeNull();
    expect(engineBoard(id)).toMatchObject({ rules: { guessRoles: true, sheriff: false, witchSelfSave: 'never' } });
    expect(skillText('witch', id).zh).toContain('不能自救');
    expect(boardProblem(findBoard(customId({ wolf: 3, merchant: 1, villager: 5 }, 'guess'))!)).toEqual({ code: 'noGuess', role: 'merchant' });
    expect(() => room(customId({ wolf: 3, merchant: 1, villager: 5 }, 'guess'))).toThrow('badRequest');
  });

  it('keep their size and wolves when the way to play changes', () => {
    const mixed = findBoard(customId({ wolf: 1, nightmare: 1, wolfKing: 1, seer: 1, merchant: 1, villager: 4 }))!;
    const guess = findBoard(withMode(mixed, 'guess'))!;
    expect(guess).toMatchObject({ guess: true, players: 9, roles: { wolf: 1, nightmare: 1, wolfKing: 1, seer: 1, villager: 5 } });
    expect(guess.roles).not.toHaveProperty('merchant');
    expect(withMode(guess, 'usual')).toBe(customId({ wolf: 1, nightmare: 1, wolfKing: 1, seer: 1, villager: 5 }));
  });

  it('can be played with two cards each, always with a Golden Baby', () => {
    const cast = { wolf: 2, wolfKing: 1, copycat: 1, seer: 1, witch: 1, hunter: 1, guard: 1 };
    const id = customId({ ...cast, villager: 10 }, 'two');
    expect(findBoard(id)).toMatchObject({ id, players: 9, cardsEach: 2, name: { zh: '自定义金宝宝 3 狼 5 神 10 民' } });
    expect(boardProblem(findBoard(id)!)).toBeNull();
    const { roles: mine, ...rules } = engineBoard(id) as BoardConfig;
    const { roles: preset, ...presetRules } = content.boards.dualIdentity;
    expect(rules).toEqual({ ...presetRules, mustDeal: ['goldenBaby'] });
    expect([...mine].sort()).toEqual([...preset].sort());
    // As few villagers as the page allows, among the most cards.
    const few = customId({ wolf: 9, ...Object.fromEntries([...choicesOf('god', 'two'), 'lampSeer', 'lonelyGirl'].map((r) => [r, 1])), villager: 8 }, 'two');
    for (const board of [customId({ wolf: 3, seer: 1, witch: 1, hunter: 1, guard: 1, idiot: 1, knight: 1, magician: 1, villager: 2 }, 'two'), few]) {
      expect(boardProblem(findBoard(board)!), board).toBeNull();
      for (let seed = 1; seed <= 200; seed++) expect(engine.newGame({ board: engineBoard(board), seed }).players.some((p) => p.combos.includes('goldenBaby'))).toBe(true);
    }
  });

  it('for six players with two cards each never deal two wolves to one player', () => {
    for (const wolf of [2, 3]) {
      const id = customId({ wolf, seer: 1, witch: 1, hunter: 1, guard: 1, villager: 8 - wolf }, 'two');
      for (let seed = 1; seed <= 200; seed++) {
        const combos = engine.newGame({ board: engineBoard(id), seed }).players.flatMap((p) => p.combos);
        expect(combos).toContain('goldenBaby');
        expect(combos).not.toContain('steelWolf');
      }
    }
  });

  it('say what is wrong with two cards each', () => {
    const two = (counts: Record<string, number>) => boardProblem(findBoard(customId(counts, 'two'))!);
    expect(two({ wolf: 2, villager: 11 })).toEqual({ code: 'badPlayers' });
    expect(two({ wolf: 2, villager: 8 })).toEqual({ code: 'badPlayers' });
    expect(two({ wolf: 4, villager: 8 })).toEqual({ code: 'tooManyWolfCards' });
    expect(two({ wolf: 3, villager: 9 })).toBeNull();
    expect(two({ lurkingWolf: 1, wolf: 1, copycat: 2, villager: 8 })).toEqual({ code: 'badRoles' });
    expect(two({ wolf: 2, awakenedGargoyle: 1, villager: 9 })).toEqual({ code: 'badRoles' });
    expect(two({ wolf: 3, seer: 1, witch: 1, hunter: 1, guard: 1, idiot: 1, knight: 1, magician: 1, mirror: 1, villager: 1 })).toEqual({ code: 'noBabies' });
    expect(two({ wolf: 2, dog: 1, villager: 9 })).toEqual({ code: 'noPartner', role: 'dog' });
  });

  it('start with the preset cast for two cards each, and keep their size', () => {
    const first = customId({ wolf: 3, seer: 1, witch: 1, hunter: 1, villager: 3 });
    const two = findBoard(withMode(findBoard(first)!, 'two'))!;
    expect(two.roles).toEqual(boards.find((b) => b.id === 'dualIdentity')!.roles);
    expect(findBoard(withMode(two, 'usual'))).toMatchObject({ players: 9, roles: { wolf: 2, wolfKing: 1, villager: 3 } });
    const six = findBoard(withMode(findBoard(customId({ wolf: 2, seer: 1, witch: 1, hunter: 1, villager: 1 }))!, 'two'))!;
    expect(six.roles).toEqual(boards.find((b) => b.id === 'dualIdentitySix')!.roles);
    for (const b of customBoards(60)) {
      const there = findBoard(withMode(b, 'two'))!;
      expect(there.players, b.id).toBe(b.players);
      expect(boardProblem(there), b.id).toBeNull();
      for (const mode of ['usual', 'guess'] as const) expect(findBoard(withMode(there, mode))!.players, b.id).toBe(b.players);
    }
  });

  it('can be chosen in the lobby, and then have their own seats and stages', () => {
    const s = act(room('classic'), 'H', { type: 'setBoard', board: nine });
    const view = viewFor(s, 'H', seen());
    expect(view.seats).toHaveLength(9);
    expect(view.steps).toEqual(expect.arrayContaining(['wolves', 'witch', 'seer', 'signup', 'exileVote']));
    expect(view.steps).not.toContain('guard');
    expect(view.steps).not.toContain('hunter');
    expect(() => act(s, 'H', { type: 'setBoard', board: customId({ wolf: 5, villager: 4 }) })).toThrow('badRequest');
  });
});
