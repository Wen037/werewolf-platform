import { expect, test } from 'vitest';
import { engine } from '../engine/src/index.ts';
import { boards, skillText } from '../shared/boards.ts';
import type { BoardId } from '../engine/src/index.ts';

const words = { never: '不能自救', firstNight: '只有第一夜可以自救' };

test('the witch card says what the engine lets her do on each board', () => {
  for (const b of boards.filter((b) => b.roles.witch)) {
    const rule = engine.newGame({ board: b.id as BoardId, seed: 1 }).rules.witchSelfSave as keyof typeof words;
    expect(skillText('witch', b.id).zh, b.id).toContain(words[rule]);
  }
});
