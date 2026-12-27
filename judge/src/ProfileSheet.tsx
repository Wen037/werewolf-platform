import { useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { MyAccount } from '../shared/protocol.ts';
import { saveProfile, signOut, type Profile } from './api.ts';
import { Avatar } from './Avatar.tsx';
import { saveMe, type BoardFailure } from './board/api.ts';
import { boardTexts } from './board/text.ts';
import { useLang } from './i18n.tsx';
import { PastGames } from './PastGames.tsx';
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
      {open && <ProfileSheet history account={account} onClose={() => setOpen(false)} onSaved={onSaved} />}
    </>
  );
}

/** What others see of this account, and the way to sign out. `history` adds the past games. */
export function ProfileSheet({ account, history = false, onClose, onSaved }: { account: MyAccount; history?: boolean; onClose: () => void; onSaved: () => void }) {
  const { lang, t: common } = useLang();
  const t = boardTexts[lang];
  const [draft, setDraft] = useState<Profile>({ name: account.name, avatar: account.avatar });
  const [picking, setPicking] = useState(false);
  /** Counts the times a change was given up, to start the field afresh. */
  const [undone, setUndone] = useState(0);
  const changing = picking || draft.name !== account.name || draft.avatar !== account.avatar;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BoardFailure | null>(null);
  const save = async (profile: Profile) => {
    setBusy(true);
    setError(null);
    const done = await saveMe(profile);
    setBusy(false);
    if (!done.ok) return setError(done.error);
    saveProfile(profile);
    onClose();
    onSaved();
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    void save(draft);
  };
  /** One Save is enough, unless the name is still to be picked. */
  const uploaded = (profile: Profile) => {
    setDraft(profile);
    if (account.named && profile.name.trim()) void save(profile);
  };
  const undo = () => {
    setDraft({ name: account.name, avatar: account.avatar });
    setPicking(false);
    setError(null);
    setUndone(undone + 1);
  };
  const leave = async (everywhere: boolean) => {
    setBusy(true);
    setError(null);
    const left = await signOut(everywhere);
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
      <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-xl">{t.renameTitle}</h2>
          <button type="button" aria-label={common.close} onClick={onClose} className="-mt-2 -mr-2 grid size-11 flex-none place-content-center">
            <svg viewBox="0 0 24 24" aria-hidden className="size-6 fill-none stroke-current stroke-2 [stroke-linecap:round]"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </div>
        <ProfileField key={undone} value={draft} me={me} onChange={setDraft} onPicking={setPicking} onUpload={uploaded} />
        {error && <p role="alert" className="text-[15px] font-bold text-wolf">✕ {common.errors[error as keyof typeof common.errors] ?? t.errors[error]}</p>}
        {/* Someone without a name yet can also save the one they have. */}
        {(changing || !account.named) && (
          <div className="grid auto-cols-fr grid-flow-col gap-3">
            {changing && <button type="button" disabled={busy} onClick={undo} className="btn btn-line">{common.cancel}</button>}
            <button disabled={busy || !draft.name.trim()} data-on={busy || undefined} className="btn btn-gold">{busy ? common.sending : t.save}</button>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-x-4 text-sm font-bold">
          <button type="button" disabled={busy} onClick={() => void leave(false)} className="min-h-11 underline">{common.signOut}</button>
          <button type="button" disabled={busy} onClick={() => void leave(true)} className="min-h-11 underline">{common.signOutEverywhere}</button>
          {account.admin && <Link to="/players" onClick={onClose} className="flex min-h-11 items-center underline">{common.playersPage}</Link>}
        </div>
      </form>
      {history && <PastGames onOpen={onClose} />}
    </Sheet>,
    document.body,
  );
}
