import { expect, it } from 'vitest';
import { content } from '../engine/src/index.ts';
import { roles } from '../shared/boards.ts';
import { texts } from '../src/i18n.tsx';

it('the Hidden Wolf is told what it learns from every role that teaches something', () => {
  const teaching = Object.keys(roles).filter((r) => r !== 'lurkingWolf' && content.roles[r as keyof typeof content.roles].mimicGives.length);
  for (const lang of ['zh', 'en'] as const) expect(Object.keys(texts[lang].mimicGives).sort()).toEqual(teaching.sort());
});
