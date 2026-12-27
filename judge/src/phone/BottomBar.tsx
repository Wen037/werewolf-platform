import type { ReactNode } from 'react';
import type { ErrorCode } from '../../shared/protocol.ts';
import { StatusLine } from './StatusLine.tsx';

/**
 * Holds the main button of a phone screen. It stays at the bottom however short the screen is;
 * everything else scrolls behind it. Must be the last thing directly inside `main`.
 */
export function BottomBar({ live, waiting, error, note, clear = false, children }: { live: boolean; waiting: unknown[]; error: ErrorCode | null; note?: ReactNode; /** Lets the picture show through. */ clear?: boolean; children?: ReactNode }) {
  return (
    <div className={`sticky bottom-0 z-5 -mx-5 flex flex-col gap-1 px-5 pt-1 pb-4 ${clear ? 'bg-linear-to-t from-night from-75% to-transparent' : 'bg-night/90'}`}>
      <StatusLine live={live} waiting={waiting} error={error} note={note} />
      {children}
    </div>
  );
}
