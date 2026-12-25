import { useEffect, useSyncExternalStore } from 'react';

/** Help for people who are here for the first time: whatever they should tap next glows, and one line says what to do. */
const KEY = 'hints';
const read = () => localStorage.getItem(KEY) !== 'off';
const listeners = new Set<() => void>();

/** Read by index.css, which makes every element with `data-hint` glow. */
const show = () => { document.documentElement.toggleAttribute('data-hints', read()); };
show();

function setHints(on: boolean) {
  localStorage.setItem(KEY, on ? 'on' : 'off');
  show();
  for (const tell of listeners) tell();
}
const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
};

export function useHints() {
  const on = useSyncExternalStore(subscribe, read);
  return { on, flip: () => setHints(!on) };
}

/** Whoever has played a whole game knows the way, unless they asked for the hints themselves. */
export function useHintsDone(played: boolean) {
  useEffect(() => {
    if (played && localStorage.getItem(KEY) === null) setHints(false);
  }, [played]);
}
