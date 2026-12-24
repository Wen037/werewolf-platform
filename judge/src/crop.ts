/**
 * Cutting a round picture out of a photo. Lengths are in widths of the square that the photo is shown in.
 * At zoom 1 the photo just covers that square, and at `ZOOM_MIN` its short side is as long as the circle is wide.
 */
export const ZOOM_MIN = 0.7;
export const ZOOM_MAX = 1.3;
export const CIRCLE = ZOOM_MIN;

export interface Size { width: number; height: number }
/** `x` and `y` say which point of the photo is in the middle of the circle, from 0 to 1. */
export interface Crop { x: number; y: number; zoom: number }

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** How large the whole photo is shown. */
export function shown({ width, height }: Size, zoom: number): Size {
  const short = Math.min(width, height);
  return { width: (width / short) * zoom, height: (height / short) * zoom };
}

/** Moves the photo by `right` and `down`, then keeps the circle full. */
export function change(size: Size, crop: Crop, zoom: number, right = 0, down = 0): Crop {
  const to = between(zoom, ZOOM_MIN, ZOOM_MAX);
  const { width, height } = shown(size, to);
  const place = (at: number, side: number) => {
    const edge = Math.min(0.5, CIRCLE / 2 / side);
    return between(at, edge, 1 - edge);
  };
  return { x: place(crop.x - right / width, width), y: place(crop.y - down / height, height), zoom: to };
}

/** The square around the circle, in the photo's own pixels. */
export function cutOut(size: Size, { x, y, zoom }: Crop): { left: number; top: number; side: number } {
  const side = (CIRCLE / zoom) * Math.min(size.width, size.height);
  return { left: x * size.width - side / 2, top: y * size.height - side / 2, side };
}
