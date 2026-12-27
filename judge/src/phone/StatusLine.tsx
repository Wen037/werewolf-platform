import { useEffect, useRef, type ReactNode } from 'react';
import type { ErrorCode } from '../../shared/protocol.ts';
import { Tick, useFlash } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { ErrorText } from '../ui.tsx';

/** One line that is always there, next to the main button. `note` is what the player should know when nothing is wrong. */
export function StatusLine({ live, waiting, error, note }: { live: boolean; waiting: unknown[]; error: ErrorCode | null; note?: ReactNode }) {
  const { t } = useLang();
  const back = useFlash();
  const was = useRef(live);
  useEffect(() => {
    if (live && !was.current) back.show();
    was.current = live;
  });
  if (live && error) return <ErrorText error={error} />;
  return (
    <p role="status" className="min-h-6 text-center text-[15px]">
      {!live ? <strong><span aria-hidden="true">⚠ </span>{waiting.length ? t.resending : t.reconnecting}</strong> : back.on ? <>{t.backOnline}<Tick /></> : note}
    </p>
  );
}
