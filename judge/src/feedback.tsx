import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ClientMessage } from '../shared/protocol.ts';
import { useLang } from './i18n.tsx';

/** How long "done" and "cancelled" stay on a button. */
const FLASH_MS = 2_000;

export const Tick = () => <span aria-hidden="true"> ✓</span>;

/** True for a moment after `show`. */
export function useFlash(): { on: boolean; show: () => void; hide: () => void } {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!count) return;
    const timer = window.setTimeout(() => setCount(0), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [count]);
  return { on: count > 0, show: () => setCount((n) => n + 1), hide: () => setCount(0) };
}

/** True for a moment after the server confirmed an action of this type. */
export function useDone(done: ClientMessage | null, type: ClientMessage['type']): boolean {
  const { on, show } = useFlash();
  const seen = useRef(done);
  useEffect(() => {
    if (seen.current === done) return;
    seen.current = done;
    if (done?.type === type) show();
  });
  return on;
}

export const isWaiting = (waiting: ClientMessage[], type: ClientMessage['type']) => waiting.some((m) => m.type === type);

/** The label of a button that talks to the server: what it does, "sending", then what was done. */
export function Label({ sending, done, doneText, children }: { sending: boolean; done?: boolean; doneText?: string; children: ReactNode }) {
  const { t } = useLang();
  if (sending) return <>{t.sending}</>;
  return done ? <>{doneText}<Tick /></> : <>{children}</>;
}

/** A short message over the page that goes away by itself. */
export function Toast({ text }: { text: string | null }) {
  return (
    <span role="status" className={text ? 'fixed inset-x-0 top-17 z-20 mx-auto w-fit max-w-[90vw] rounded-lg bg-panel px-4 py-2 font-bold text-ink' : 'sr-only'}>
      {text}
    </span>
  );
}
