import { useState } from 'react';
import { avatarUrl } from '../shared/avatar.ts';
import type { Review } from '../shared/review.ts';
import { pixelFace } from './Avatar.tsx';
import { Toast, useFlash } from './feedback.tsx';
import { useLang } from './i18n.tsx';
import { fileName, reviewHtml, reviewTxt, type FileInfo } from './review-file.ts';
import { reviewTexts } from './review-text.ts';
import { reviewLink } from './ShareButton.tsx';

/** Saves the review as a text file, or as a web page that opens without a network. */
export function SaveReview({ id, review }: { id: string; review: Review }) {
  const { lang, t: common } = useLang();
  const t = reviewTexts[lang];
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const saved = useFlash();
  const info: FileInfo = { lang, brand: common.brand, room: `${common.room} ${review.code}`, link: review.guest ? null : reviewLink(id) };

  const save = async (ending: 'txt' | 'html') => {
    setBusy(true);
    setFailed(false);
    try {
      // The mark at the start tells older programs that the text is UTF-8.
      const file = ending === 'txt'
        ? new Blob(['\ufeff', reviewTxt(review, info)], { type: 'text/plain;charset=utf-8' })
        : new Blob([reviewHtml(review, await facesOf(review), info)], { type: 'text/html;charset=utf-8' });
      download(file, fileName(review, info, ending));
      saved.show();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <h2 className="mb-3 text-xl">{t.save}</h2>
      {/MicroMessenger/i.test(navigator.userAgent) ? <p className="text-sm text-soft">{t.saveWeChat}</p> : (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" disabled={busy} onClick={() => void save('txt')} className="btn btn-line">{t.saveTxt}</button>
          <button type="button" disabled={busy} onClick={() => void save('html')} className="btn btn-line">{t.savePage}</button>
        </div>
      )}
      <Toast text={failed ? t.saveFailed : saved.on ? t.saved : null} />
    </section>
  );
}

function download(file: Blob, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  // Some phones ask first, and read the file only after that.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

/** Every player's picture, as text that fits inside the page. */
async function facesOf(review: Review): Promise<Map<string, string>> {
  const avatars = [...new Set(review.players.map((p) => p.avatar))];
  return new Map(await Promise.all(avatars.map(async (avatar) => [avatar, await pictureData(avatar) ?? pixelFace(avatar)] as const)));
}

/** Null when there is no picture, or it does not load. */
async function pictureData(avatar: string): Promise<string | null> {
  const url = avatarUrl(avatar);
  if (!url) return null;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    if (!res.ok || !blob.type.startsWith('image/')) return null;
    return await new Promise((done, fail) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.onerror = () => fail(reader.error);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
