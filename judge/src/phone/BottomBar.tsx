import type { ReactNode } from 'react';
import type { ErrorCode } from '../../shared/protocol.ts';
import { StatusLine } from './StatusLine.tsx';

/**
 * Holds the main button of a phone screen. It stays at the bottom however short the screen is;
 * everything else scrolls behind it. Must be the last thing directly inside `main`.
 */
export function BottomBar({ live, busy, error, children }: { live: boolean; busy: boolean; error: ErrorCode | null; children?: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-5 -mx-5 flex flex-col gap-1 bg-night/90 px-5 pt-1 pb-4">
      <StatusLine live={live} busy={busy} error={error} />
      {children}
    </div>
  );
}
