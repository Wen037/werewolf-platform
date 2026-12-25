import { useEffect, useState } from 'react';

const secondsTo = (end: number) => Math.max(0, Math.ceil((end - Date.now()) / 1000));

/** Whole seconds until `endsAt` on the server's clock, never more than `most`. Draws the page again only when the number changes. */
export function useSeconds(endsAt: number | null, clockGap: number, most: number): number {
  const end = endsAt === null ? null : endsAt - clockGap;
  const [, setLeft] = useState(0);
  useEffect(() => {
    if (end === null) return;
    setLeft(secondsTo(end));
    const timer = window.setInterval(() => setLeft(secondsTo(end)), 250);
    return () => window.clearInterval(timer);
  }, [end]);
  return end === null ? 0 : Math.min(most, secondsTo(end));
}
