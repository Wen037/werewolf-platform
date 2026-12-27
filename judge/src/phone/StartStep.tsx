import type { ReactNode } from 'react';
import { Tick } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';

/** Next to a button the host needs before a game: which step it is, and what it is for. */
export function StartStep({ no, done = false, className = '', children }: { no: number; done?: boolean; className?: string; children: ReactNode }) {
  const { t } = useLang();
  return (
    <span className={`text-[13px] leading-snug over-rose ${className}`}>
      <strong className={`mr-1.5 inline-block rounded-full px-2 ${done ? 'bg-[#4fd08f]/20 text-[#8be8b8]' : 'bg-[#ffe9a8]/20 text-[#ffe9a8]'}`}>{t.stepNo(no)}{done && <Tick />}</strong>
      {children}
    </span>
  );
}
