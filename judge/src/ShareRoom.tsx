import { useState } from 'react';
import { Tick } from './feedback.tsx';
import { useLang } from './i18n.tsx';
import { JoinQr } from './ui.tsx';

export const roomLink = (code: string, password: string) => `${location.origin}/r/${code}#${password}`;

/** QR code for people at the table; links for people who are still on the way. */
export function ShareRoom({ code, password, board }: { code: string; password: string; board: string }) {
  const { t } = useLang();
  const [copied, setCopied] = useState<boolean | null>(null);
  const link = roomLink(code, password);
  const text = t.shareText(code, password, board);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${text}\n${link}`);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const button = 'btn flex items-center justify-center text-[15px] text-white';
  return (
    <>
      <JoinQr code={code} password={password} />
      <p className="text-center text-xl font-bold tabular-nums">
        {t.room} {code} · {t.password} {password}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <a className={`${button} bg-[#0b7a3b]`} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`}>WhatsApp</a>
        <a className={`${button} bg-[#0a6ea8]`} target="_blank" rel="noreferrer" href={`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`}>Telegram</a>
      </div>
      <button type="button" onClick={copy} data-on={copied || undefined} className="btn btn-line">{copied ? <>{t.linkCopied}<Tick /></> : t.copyLink}</button>
      {copied === false && <p role="alert" className="font-bold text-wolf"><span aria-hidden="true">✕ </span>{t.copyFailed}</p>}
      {copied === false && <p className="select-all wrap-anywhere text-sm">{link}</p>}
    </>
  );
}
