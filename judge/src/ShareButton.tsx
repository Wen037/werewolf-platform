import { useEffect, useState } from 'react';
import { Toast } from './feedback.tsx';
import { useLang } from './i18n.tsx';

export const reviewLink = (id: string) => `${location.origin}/g/${id}`;

/**
 * A share icon. Opens the phone's own share menu; where there is none (WeChat, most computers) it copies the link.
 * `onManual` runs when copying is not allowed either, so the page can show the link itself. `onTap` runs at every tap.
 */
export function ShareButton({ label, text, url, onManual, onTap, hint = false, className = 'btn-line rounded-lg' }: { label: string; text: string; url: string; onManual: () => void; onTap?: () => void; /** What a newcomer should tap. */ hint?: boolean; className?: string }) {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 3000);
    return () => clearTimeout(timer);
  }, [copied]);

  const share = async () => {
    onTap?.();
    if ('share' in navigator) {
      try {
        return await navigator.share({ text, url });
      } catch (e) {
        if ((e as Error).name === 'AbortError') return; // The person closed the menu.
      }
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setCopied(true);
    } catch {
      onManual();
    }
  };

  return (
    <>
      <button type="button" onClick={share} data-hint={hint || undefined} aria-label={label} title={label} className={`grid size-11 place-items-center ${className}`}>
        <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
        </svg>
      </button>
      <Toast text={copied ? t.linkCopied : null} />
    </>
  );
}
