import { useEffect, useRef } from 'react';

/** How much of the remaining distance is covered each frame. */
const FOLLOW = 0.12;
const DRIFT_MS = 14_000;
/** With reduced motion set on the device, layers still answer to the mouse, but only this much of the way. */
const CALM_REACH = 0.35;

/**
 * Sets `--sway` from -0.5 (left) to 0.5 (right) on the element, so that layers inside can move by different amounts
 * and give depth, as on the old werewolf.sg. It follows the mouse; without a mouse it drifts slowly by itself.
 */
export function useSway<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hasMouse = matchMedia('(hover: hover)').matches;
    if (calm && !hasMouse) return;
    const reach = calm ? CALM_REACH : 1;
    let target = 0;
    let now = 0;
    let frame = 0;
    const move = (e: PointerEvent) => (target = (e.clientX / innerWidth - 0.5) * reach);
    const step = (time: number) => {
      if (!hasMouse) target = Math.sin((time / DRIFT_MS) * 2 * Math.PI) / 2;
      if (Math.abs(target - now) > 0.0005) {
        now += (target - now) * FOLLOW;
        ref.current?.style.setProperty('--sway', now.toFixed(4));
      }
      frame = requestAnimationFrame(step);
    };
    if (hasMouse) addEventListener('pointermove', move);
    frame = requestAnimationFrame(step);
    return () => {
      removeEventListener('pointermove', move);
      cancelAnimationFrame(frame);
    };
  }, []);
  return ref;
}
