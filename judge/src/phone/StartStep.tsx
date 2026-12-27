import type { ReactNode } from 'react';
import { Tick } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';

/** Next to a button the host needs before a game: which step it is, and what it is for. */
export function StartStep({ no, done = false, className = '', children }: { no: number; done?: boolean; className?: string; children: ReactNode }) {
  const { t } = useLang();
  return (
    <span className={`text-[13px] leading-snug over-rose ${className}`}>
      <strong className={`mr-1.5 inline-block rounded-full px-2 text-ink [text-shadow:none] ${done ? 'bg-[#7be6af]/65' : 'bg-[#ffe494]/65'}`}>{t.stepNo(no)}{done && <Tick />}</strong>
      {children}
    </span>
  );
}
