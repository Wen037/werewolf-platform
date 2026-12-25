import { useEffect, useRef, useState } from 'react';
import { CHARACTERS, characters, type PictureError } from '../shared/avatar.ts';
import { roles } from '../shared/boards.ts';
import type { Me } from '../shared/protocol.ts';
import { fetchMe, googleUrl, randomAvatar } from './api.ts';
import { Avatar } from './Avatar.tsx';
import { useLang } from './i18n.tsx';
import { PictureCrop } from './PictureCrop.tsx';
import { openPicture } from './pictures.ts';

const LINE = 'btn btn-line flex items-center justify-center px-3 text-center text-[15px] break-keep';

/** Only changes the choice. Whoever shows this saves it together with the name. `onUpload` gets a picture that the person has already pressed Save for. */
export function AvatarPicker({ value, onPick, onUpload }: { value: string; onPick: (avatar: string) => void; onUpload: (avatar: string) => void }) {
  const { lang, t } = useLang();
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PictureError | null>(null);
  const [picture, setPicture] = useState<HTMLCanvasElement | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => void fetchMe().then(setMe), []);

  const look = async (chosen: File | undefined) => {
    if (!chosen) return;
    setBusy(true);
    setError(null);
    const found = await openPicture(chosen);
    setBusy(false);
    if (found) setPicture(found);
    else setError('badPicture');
  };
  const choose = (avatar: string) => {
    setError(null);
    onPick(avatar);
  };
  const account = me?.account;
  const google = account?.googleAvatar;

  return (
    <div role="group" aria-label={t.newAvatar} className="flex flex-col gap-3 rounded-xl border-[1.5px] border-rule p-3">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(52px,1fr))] justify-items-center gap-2">
        {google && <Face avatar={google} label={t.googleAvatar} on={value === google} onClick={() => choose(google)} />}
        {characters.map((c) => <Face key={c} avatar={`art:${c}`} label={roles[CHARACTERS[c]]!.name[lang]} on={value === `art:${c}`} onClick={() => choose(`art:${c}`)} />)}
      </div>
      <div className="flex flex-wrap gap-2 *:flex-1">
        {account && <button type="button" disabled={busy} data-on={busy || undefined} onClick={() => file.current!.click()} className={LINE}>{busy ? t.openingPicture : t.uploadAvatar}</button>}
        {/* Someone whose Google picture is not kept here yet gets it by signing in once more. */}
        {account?.google && !google && <a href={`${googleUrl(location.href)}&face=1`} className={LINE}>{t.getGoogleAvatar}</a>}
        <button type="button" onClick={() => choose(randomAvatar())} className={LINE}>{t.randomAvatar}</button>
      </div>
      <input ref={file} type="file" accept="image/*" hidden aria-label={t.uploadAvatar} onChange={(e) => { void look(e.target.files?.[0]); e.target.value = ''; }} />
      {me?.signIn && !account && <p className="text-sm text-muted">{t.uploadNeedsSignIn}</p>}
      {error && <p role="alert" className="text-[15px] font-bold text-wolf">✕ {t.pictureErrors[error]}</p>}
      {picture && <PictureCrop picture={picture} onClose={() => setPicture(null)} onDone={(avatar) => { setPicture(null); onUpload(avatar); }} />}
    </div>
  );
}

function Face({ avatar, label, on, onClick }: { avatar: string; label: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={label} aria-pressed={on} onClick={onClick} className={`relative size-13 rounded-full border-[3px] ${on ? 'border-gold' : 'border-transparent'}`}>
      <Avatar seed={avatar} className="size-full" />
      {on && <span aria-hidden className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-gold text-xs font-bold text-ink">✓</span>}
    </button>
  );
}
