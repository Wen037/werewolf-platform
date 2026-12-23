import { useEffect, useState } from 'react';

/** Whole seconds until `endsAt` on the server's clock, never more than `most`. */
export function useSeconds(endsAt: number | null, clockGap: number, most: number): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (endsAt === null) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [endsAt]);
  if (endsAt === null) return 0;
  return Math.min(most, Math.max(0, Math.ceil((endsAt - now - clockGap) / 1000)));
}
