import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { roles } from '../shared/boards.ts';
import { artOf, frameFiles } from '../src/art.ts';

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

test('the frame around the big pictures is see-through, small, and the same for every role', () => {
  const css = readFileSync('src/index.css', 'utf8');
  for (const path of frameFiles) {
    const file = readFileSync(`public${path}`);
    expect(file.toString('latin1', 12, 16), path).toBe('VP8X');
    expect(file[20]! & 0x10, path).toBe(0x10);
    expect(file.length, path).toBeLessThan(40_000);
    // What is loaded ahead is what the style sheet draws.
    expect(css).toContain(`url('${path}')`);
  }
});
