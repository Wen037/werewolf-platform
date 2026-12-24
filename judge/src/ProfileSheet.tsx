import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { MyAccount } from '../shared/protocol.ts';
import { saveProfile, signOut, type Profile } from './api.ts';
import { Avatar } from './Avatar.tsx';
import { saveMe, type BoardFailure } from './board/api.ts';
import { boardTexts } from './board/text.ts';
import { useLang } from './i18n.tsx';
import { ProfileField } from './ProfileField.tsx';
import { Sheet } from './ui.tsx';

/** The name and picture at the top of a page. Opens the sheet to change them. */
export function AccountButton({ account, onSaved }: { account: MyAccount; onSaved: () => void }) {
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" title={boardTexts[lang].account} onClick={() => setOpen(true)} className="flex min-h-11 min-w-11 items-center justify-center gap-2 px-1 font-bold sm:px-2">
        <Avatar seed={account.avatar} className="size-9 flex-none" />
        <span className="max-w-32 truncate max-sm:sr-only">{account.name}</span>
      </button>
      {open && <ProfileSheet account={account} onClose={() => setOpen(false)} onSaved={onSaved} />}
    </>
  );
}

/** What others see of this account, and the way to sign out. */
export function ProfileSheet({ account, onClose, onSaved }: { account: MyAccount; onClose: () => void; onSaved: () => void }) {
  const { lang, t: common } = useLang();
  const t = boardTexts[lang];
  const [draft, setDraft] = useState<Profile>({ name: account.name, avatar: account.avatar });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BoardFailure | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    setError(null);
    const done = await saveMe(draft);
    setBusy(false);
    if (!done.ok) return setError(done.error);
    saveProfile(draft);
    onClose();
    onSaved();
  };
  const leave = async () => {
    setBusy(true);
    setError(null);
    const left = await signOut();
    setBusy(false);
    if (!left) return setError('offline');
    onClose();
    onSaved();
  };
  // An admin's own name stays open to change.
  const me = { ...account, named: account.named && !account.admin };
  // Outside the page's own form, because a form cannot hold another one.
  return createPortal(
    <Sheet onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4 text-ink">
        <h2 className="text-xl">{t.renameTitle}</h2>
        <ProfileField value={draft} me={me} onChange={setDraft} />
        {error && <p role="alert" className="text-[15px] font-bold text-wolf">✕ {common.errors[error as keyof typeof common.errors] ?? t.errors[error]}</p>}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" disabled={busy} onClick={onClose} className="btn btn-line">{common.cancel}</button>
          <button disabled={busy || !draft.name.trim()} data-on={busy || undefined} className="btn btn-gold">{busy ? common.sending : t.save}</button>
        </div>
        <div className="flex justify-between text-sm font-bold">
          <button type="button" disabled={busy} onClick={leave} className="min-h-11 underline">{common.signOut}</button>
          {account.admin && <Link to="/players" onClick={onClose} className="flex min-h-11 items-center underline">{common.playersPage}</Link>}
        </div>
      </form>
    </Sheet>,
    document.body,
  );
}
