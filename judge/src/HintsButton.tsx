import { useHints } from './hints.ts';
import { useLang } from './i18n.tsx';

export function HintsButton({ className = '' }: { className?: string }) {
  const { t } = useLang();
  const { on, flip } = useHints();
  return <button type="button" aria-pressed={on} onClick={flip} className={`min-h-11 text-sm font-bold whitespace-nowrap underline ${className}`}>{on ? t.hintsOn : t.hintsOff}</button>;
}
