import { useRef, useState, type HTMLAttributes } from 'react';

/** Longer than a tap. */
const HOLD_MS = 350;

/** Tells a long press from a tap: `held` until the finger is lifted, and the click that follows is left out. */
export function useHold(): { held: boolean; hold: HTMLAttributes<HTMLElement> } {
  const [held, setHeld] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const long = useRef(false);
  const stop = () => { clearTimeout(timer.current); setHeld(false); };
  return {
    held,
    hold: {
      onPointerDown: () => {
        clearTimeout(timer.current);
        long.current = false;
        timer.current = setTimeout(() => { long.current = true; setHeld(true); }, HOLD_MS);
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onPointerLeave: stop,
      onContextMenu: (e) => e.preventDefault(),
      onClickCapture: (e) => {
        if (long.current) e.stopPropagation();
        long.current = false;
      },
    },
  };
}
