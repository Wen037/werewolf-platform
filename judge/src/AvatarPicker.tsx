import { useEffect, useRef, useState } from 'react';
import { CHARACTERS, characters, type PictureError } from '../shared/avatar.ts';
import { roles } from '../shared/boards.ts';
import type { Me } from '../shared/protocol.ts';
import { fetchMe, googleUrl, randomAvatar } from './api.ts';
import { Avatar } from './Avatar.tsx';
import { useLang } from './i18n.tsx';
import { uploadPicture } from './pictures.ts';

const LINE = 'btn btn-line flex items-center justify-center px-3 text-center text-[15px] break-keep';

/** Only changes the choice. Whoever shows this saves it together with the name. */
export function AvatarPicker({ value, onPick }: { value: string; onPick: (avatar: string) => void }) {
  const { lang, t } = useLang();
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<PictureError | 'offline' | null>(null);
  const file = useRef<HTMLInputElement>(null);
  /** The upload may end after other changes, so it must use the newest one. */
  const pick = useRef(onPick);
  useEffect(() => { pick.current = onPick; });
  useEffect(() => void fetchMe().then(setMe), []);

  const upload = async (picture: File | undefined) => {
    if (!picture) return;
    setBusy(true);
    setError(null);
    const done = await uploadPicture(picture);
    setBusy(false);
    if ('error' in done) setError(done.error);
    else pick.current(done.avatar);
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
        {account && <button type="button" disabled={busy} data-on={busy || undefined} onClick={() => file.current!.click()} className={LINE}>{busy ? t.uploading : t.uploadAvatar}</button>}
        {/* Someone whose Google picture is not kept here yet gets it by signing in once more. */}
        {account?.google && !google && <a href={`${googleUrl(location.href)}&face=1`} className={LINE}>{t.getGoogleAvatar}</a>}
        <button type="button" onClick={() => choose(randomAvatar())} className={LINE}>{t.pixelAvatar}</button>
      </div>
      <input ref={file} type="file" accept="image/*" hidden aria-label={t.uploadAvatar} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
      {me?.signIn && !account && <p className="text-sm text-muted">{t.uploadNeedsSignIn}</p>}
      {error && <p role="alert" className="text-[15px] font-bold text-wolf">✕ {error === 'offline' ? t.offlineError : t.pictureErrors[error]}</p>}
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
