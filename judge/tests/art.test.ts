import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { roles } from '../shared/boards.ts';
import { artOf } from '../src/art.ts';

test('every role has a picture that exists', () => {
  for (const role of Object.keys(roles)) {
    const art = artOf(role);
    expect(art && existsSync(`public${art}`), role).toBe(true);
  }
});

test('no role stands on a white square: every picture has clear parts', () => {
  for (const role of Object.keys(roles)) {
    const file = readFileSync(`public${artOf(role)}`);
    // The header of a WebP picture says whether it has transparency.
    expect(file.toString('latin1', 12, 16), role).toBe('VP8X');
    expect(file[20]! & 0x10, role).toBe(0x10);
  }
});
