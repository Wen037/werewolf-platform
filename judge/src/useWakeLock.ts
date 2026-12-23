import { useEffect } from 'react';

/** Older phones, and some browsers inside other apps, cannot keep the screen on. */
export const canStayAwake = 'wakeLock' in navigator;

/** Keeps the screen on during a game. The browser drops the lock when the page is hidden, so ask again. */
export function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !canStayAwake) return;
    let lock: WakeLockSentinel | null = null;
    let asking = false;
    let over = false;
    const ask = async () => {
      if (document.hidden || asking || (lock && !lock.released)) return;
      asking = true;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (over) void got.release();
        else lock = got;
      } catch {
        // Low battery, for example. The next tap asks again.
      }
      asking = false;
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    document.addEventListener('click', ask);
    return () => {
      over = true;
      document.removeEventListener('visibilitychange', ask);
      document.removeEventListener('click', ask);
      void lock?.release();
    };
  }, [on]);
}
