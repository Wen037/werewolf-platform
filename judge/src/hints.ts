import { useSyncExternalStore } from 'react';

/** Help for people who are here for the first time: whatever they should tap next glows, and one line says what to do. On until the player turns them off. */
// Under 'hints' and 'tips', finished games used to turn them off, also for hosts who still needed them, so those keys are no longer read.
const KEY = 'guide';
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
