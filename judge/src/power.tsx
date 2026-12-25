import { useEffect, useState } from 'react';
import type { GameView } from '../shared/protocol.ts';
import { dayTexts, type DayStage } from './day-text.ts';
import { useLang } from './i18n.tsx';

/** Moving decorations keep the graphics chip busy for as long as they move, so they stop this long after the last touch. */
const STILL_MS = 10_000;
/** During a long talk nobody needs the picture. Black saves the most on screens that light every dot by itself. */
const DARK_MS = 30_000;
/** Nothing to do here but listen, and the next stage lights the page again. */
const TALKS = ['campaign', 'speech', 'exilePk', 'plea', 'lastWords'];
/** Whoever times the talk on this phone is looking at it. */
const TIMING = '[data-timer="running"], [data-timer="ringing"]';

/** Every stage starts again. `wake` ends the dark. */
function useUntouched(at: string, mayDarken: boolean) {
  const [still, setStill] = useState(false);
  const [dark, setDark] = useState(false);
  useEffect(() => {
    let resting = 0;
    let sleeping = 0;
    const darken = () => {
      if (document.querySelector(TIMING)) sleeping = window.setTimeout(darken, DARK_MS);
      else setDark(true);
    };
    const again = () => {
      window.clearTimeout(resting);
      window.clearTimeout(sleeping);
      setStill(false);
      resting = window.setTimeout(() => setStill(true), STILL_MS);
      if (mayDarken) sleeping = window.setTimeout(darken, DARK_MS);
    };
    setDark(false);
    again();
    // Not 'scroll': the public record also scrolls by itself, and nobody touched the phone then.
    const events = ['pointerdown', 'touchmove', 'wheel', 'keydown'];
    events.forEach((e) => document.addEventListener(e, again, { capture: true, passive: true }));
    return () => {
      window.clearTimeout(resting);
      window.clearTimeout(sleeping);
      events.forEach((e) => document.removeEventListener(e, again, true));
    };
  }, [at, mayDarken]);
  return { still, dark, wake: () => setDark(false) };
}

/**
 * Saves the battery of a phone that stays on for a whole game. At night decorations never move, on any phone:
 * if a touch set them going, everyone could see from across the table who is acting.
 */
export function PowerSaver({ game, live }: { game: GameView | null; live: boolean }) {
  const { lang, t } = useLang();
  const stage = game?.stage;
  const talk = stage && TALKS.includes(stage.kind) ? (stage as DayStage) : null;
  const { still, dark, wake } = useUntouched(game?.at ?? '', !!talk);
  const stop = stage?.kind === 'night' || still;
  useEffect(() => {
    document.documentElement.toggleAttribute('data-still', stop);
    return () => document.documentElement.removeAttribute('data-still');
  }, [stop]);

  if (!dark || !talk) return null;
  // It goes away with the whole tap, not when the finger lands: otherwise the tap would also reach what is behind it.
  return (
    <button type="button" onClick={wake} className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-black p-6 text-[#8b84a0]">
      <span className="text-lg">{live ? dayTexts[lang].heading(talk).title : t.reconnecting}</span>
      <span className="text-sm">{t.powerSaving}</span>
    </button>
  );
}
