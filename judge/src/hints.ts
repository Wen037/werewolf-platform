import { useEffect, useSyncExternalStore } from 'react';

/** Help for people who are here for the first time: whatever they should tap next glows, and one line says what to do. */
// Under 'hints', one finished game used to turn them off, so that key is no longer read.
const KEY = 'tips';
const GAMES = 'tipGames';
/** After so many whole games a player knows the way. */
const ENOUGH = 3;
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

/** Whoever has played enough whole games knows the way, unless they asked for the hints themselves. `at` names a stage of the game that ended. */
export function countGame(at: string) {
  if (localStorage.getItem(KEY) !== null) return;
  // The page may be opened again after the same game.
  const games = new Set([...(localStorage.getItem(GAMES) ?? '').split(' ').filter(Boolean), at.split(':')[0]!]);
  localStorage.setItem(GAMES, [...games].join(' '));
  if (games.size >= ENOUGH) setHints(false);
}
export function useHintsDone(at: string | null) {
  useEffect(() => { if (at !== null) countGame(at); }, [at]);
}
