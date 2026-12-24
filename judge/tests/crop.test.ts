import { describe, expect, it } from 'vitest';
import { change, cutOut, ZOOM_MAX, ZOOM_MIN } from '../src/crop.ts';

const middle = { x: 0.5, y: 0.5, zoom: 1 };

describe('cutting an avatar out of a photo', () => {
  it('starts in the middle, and takes the whole short side when zoomed out', () => {
    const photo = { width: 1000, height: 500 };
    expect(cutOut(photo, middle)).toEqual({ left: 325, top: 75, side: 350 });
    const out = cutOut(photo, change(photo, middle, 0));
    expect(out.side).toBeCloseTo(500);
    expect(out.top).toBeCloseTo(0);
    expect(change(photo, middle, 9).zoom).toBe(ZOOM_MAX);
  });

  it('follows the finger', () => {
    // At zoom 1 the short side is as wide as the frame.
    expect(cutOut({ width: 1000, height: 500 }, change({ width: 1000, height: 500 }, middle, 1, 0.1)).left).toBeCloseTo(275);
  });

  it.each([[1000, 500], [500, 1000], [300, 300], [4096, 3]])('keeps the circle full for %i × %i', (width, height) => {
    const photo = { width, height };
    for (const from of [ZOOM_MIN, 1, ZOOM_MAX]) {
      for (const [right, down] of [[99, 99], [-99, -99], [99, -99], [0, 0]] as const) {
        // Also when zooming out again from a corner.
        for (const crop of [change(photo, middle, from, right, down), change(photo, change(photo, middle, from, right, down), ZOOM_MIN)]) {
          const { left, top, side } = cutOut(photo, crop);
          expect(left).toBeGreaterThan(-0.001);
          expect(top).toBeGreaterThan(-0.001);
          expect(left + side).toBeLessThan(width + 0.001);
          expect(top + side).toBeLessThan(height + 0.001);
        }
      }
    }
  });
});
