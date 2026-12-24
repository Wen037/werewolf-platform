import { useEffect, useRef } from 'react';
import { useLang } from './i18n.tsx';

interface Turnstile {
  render(at: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
}
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let loading: Promise<Turnstile> | null = null;
function load(): Promise<Turnstile> {
  loading ??= new Promise<Turnstile>((done, failed) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.onload = () => done((window as unknown as { turnstile: Turnstile }).turnstile);
    script.onerror = failed;
    document.head.append(script);
  }).catch((e: unknown) => {
    loading = null;
    throw e;
  });
  return loading;
}

/** Shows nothing unless Turnstile wants a tap. A pass works once, so give this a new `key` after using one. */
export function Captcha({ site, onPass, onFail }: { site: string; onPass: (pass: string | null) => void; onFail: () => void }) {
  const { lang } = useLang();
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let id: string | null = null;
    let gone = false;
    load().then((turnstile) => {
      if (gone) return;
      id = turnstile.render(at.current!, {
        sitekey: site,
        // The same as CAPTCHA_ACTION on the server.
        action: 'code',
        appearance: 'interaction-only',
        size: 'flexible',
        theme: 'dark',
        language: lang === 'zh' ? 'zh-cn' : 'en',
        callback: onPass,
        'expired-callback': () => onPass(null),
        'error-callback': () => {
          onFail();
          return true;
        },
      });
    }, () => gone || onFail());
    return () => {
      gone = true;
      if (id !== null) void load().then((turnstile) => turnstile.remove(id!));
    };
  }, [site, lang]);
  return <div ref={at} />;
}
