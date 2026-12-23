import { useEffect, useState } from 'react';
import { useLang } from './i18n.tsx';

export const reviewLink = (id: string) => `${location.origin}/g/${id}`;

/**
 * A share icon. Opens the phone's own share menu; where there is none (WeChat, most computers) it copies the link.
 * `onManual` runs when copying is not allowed either, so the page can show the link itself.
 */
export function ShareButton({ label, text, url, onManual }: { label: string; text: string; url: string; onManual: () => void }) {
  const { t } = useLang();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 3000);
    return () => clearTimeout(timer);
  }, [copied]);

  const share = async () => {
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
      <button type="button" onClick={share} aria-label={label} title={label} className="btn-line grid size-11 place-items-center rounded-lg">
        <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
        </svg>
      </button>
      <span role="status" className={copied ? 'fixed inset-x-0 top-17 z-20 mx-auto w-fit rounded-lg bg-panel px-4 py-2 font-bold text-ink' : 'sr-only'}>
        {copied && t.linkCopied}
      </span>
    </>
  );
}
