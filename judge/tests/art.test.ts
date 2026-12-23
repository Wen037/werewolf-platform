import { existsSync } from 'node:fs';
import { expect, test } from 'vitest';
import { roles } from '../shared/boards.ts';
import { artOf } from '../src/art.ts';

test('every role has a picture that exists', () => {
  for (const role of Object.keys(roles)) {
    const art = artOf(role);
    expect(art && existsSync(`public${art}`), role).toBe(true);
  }
});
