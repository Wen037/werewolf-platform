import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import type { Me } from '../../shared/protocol.ts';
import { fetchMe, signInUrl, type Profile } from '../api.ts';
import { Avatar } from '../Avatar.tsx';
import { useLang } from '../i18n.tsx';
import { ProfileField } from '../ProfileField.tsx';
import { Brand, Confirm, LangButton, Sheet } from '../ui.tsx';
import { remove, saveMe, setLike, type BoardFailure, type Kind } from './api.ts';
import { boardTexts } from './text.ts';

export const WIDE = 'mx-auto w-full max-w-6xl px-5';
/** Links and small buttons inside a post. */
export const SMALL = 'inline-flex min-h-11 items-center px-1 text-sm font-bold';

export function useBoardText() {
  const { lang, t: common } = useLang();
  return { lang, common, t: boardTexts[lang] };
}

/** Runs when the person comes back to the page, for example from the game. */
export function useReturn(run: () => void) {
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && latest.current();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
}

/** Unsent text, kept in this tab through a reload or a sign-in. */
export function useDraft<T>(key: string, empty: T) {
  const [draft, setDraft] = useState<T>(() => {
    try {
      return { ...empty, ...JSON.parse(sessionStorage.getItem(key) ?? '{}') };
    } catch {
      return empty;
    }
  });
  const change = (part: Partial<T>) => {
    const next = { ...draft, ...part };
    sessionStorage.setItem(key, JSON.stringify(next));
    setDraft(next);
  };
  const clear = () => {
    sessionStorage.removeItem(key);
    setDraft(empty);
  };
  return { draft, change, clear };
}

export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  const [unknown, setUnknown] = useState(false);
  const reload = useCallback(async () => {
    const found = await fetchMe();
    setUnknown(!found);
    // Someone who was signed in stays so when the network drops.
    if (found) setMe(found);
  }, []);
  useEffect(() => void reload(), [reload]);
  return { me, unknown, reload };
}

const NOTE_MS = { good: 2_500, bad: 6_000 };

/** Says for a moment what just happened, or, for longer, why it did not. */
export function useNote(me: Me | null) {
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const { t } = useBoardText();
  useEffect(() => {
    if (!note) return;
    const timer = window.setTimeout(() => setNote(null), note.bad ? NOTE_MS.bad : NOTE_MS.good);
    return () => window.clearTimeout(timer);
  }, [note]);
  const say = useCallback((text: string) => setNote({ text, bad: false }), []);
  const fail = (error: BoardFailure) => setNote({ text: error === 'signInFirst' && me && !me.signIn ? t.signInOff : t.errors[error], bad: true });
  const view = (
    <p role="status" className={note ? `fixed inset-x-4 top-4 z-30 mx-auto w-fit max-w-md rounded-lg px-5 py-3 text-center font-bold text-white shadow-lg ${note.bad ? 'bg-wolf' : 'bg-[#0e1b2b]'}` : 'sr-only'}>
      {note && <>{note.bad && <span aria-hidden>✕ </span>}{note.text}</>}
    </p>
  );
  return { say, fail, view };
}

export function BoardNav({ me }: { me: Me | null }) {
  const { common, t } = useBoardText();
  return (
    <header className={`${WIDE} flex flex-wrap items-center justify-between gap-x-6 py-3 text-white`}>
      <Link to="/"><Brand /></Link>
      <nav aria-label={t.nav} className="flex items-center gap-1 text-[15px] whitespace-nowrap max-sm:-ml-2">
        <Link to="/" className="flex min-h-11 items-center px-2">{t.home}</Link>
        <Link to="/board" aria-current="page" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.board}</Link>
        {me?.account ? <span className="flex items-center gap-2 px-2 font-bold"><Avatar seed={me.account.avatar} className="size-8 flex-none" /><span className="max-w-24 truncate max-sm:sr-only">{me.account.name}</span></span> : me?.signIn && <a href={hereAfterSignIn()} className="flex min-h-11 items-center px-2">{common.account}</a>}
        <LangButton />
      </nav>
    </header>
  );
}

export function BoardFoot() {
  const { t } = useBoardText();
  return (
    <footer className="bg-[#081a33] text-sm text-[#bcd3dc]">
      <div className={`${WIDE} flex flex-wrap justify-between gap-x-6 gap-y-2 py-6`}><span>werewolf.sg</span><span>{t.foot}</span></div>
    </footer>
  );
}

const hereAfterSignIn = () => signInUrl(location.pathname + location.search);

/** Shows the form only to someone who may write now, and tells everyone else why not. */
export function Gate({ me, unknown, retry, playing, children }: { me: Me | null; unknown: boolean; retry: () => void; playing: boolean; children: ReactNode }) {
  const { common, t } = useBoardText();
  if (!me) return unknown && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border-2 border-dashed border-[#567080] p-5"><p className="min-w-52 flex-1">{t.cannotCheck}</p><button type="button" onClick={retry} className="btn btn-line">{t.retry}</button></div>;
  if (me.account && !playing) return <>{children}</>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border-2 border-dashed border-[#567080] p-5">
      <p className="min-w-52 flex-1">{!me.signIn ? t.signInOff : me.account ? t.playing : t.signInWhy}</p>
      {me.signIn && !me.account && <a href={hereAfterSignIn()} className="btn btn-gold flex items-center">{common.signIn}</a>}
    </div>
  );
}

/** Google gives a real name, so people see which name goes public and can change it. */
export function PostingAs({ account, onSaved }: { account: Profile; onSaved: () => void }) {
  const { common, t } = useBoardText();
  const [draft, setDraft] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BoardFailure | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setBusy(true);
    const done = await saveMe(draft!);
    setBusy(false);
    if (!done.ok) return setError(done.error);
    setDraft(null);
    onSaved();
  };
  return (
    <div className="flex flex-wrap items-center gap-x-3 text-sm text-[#42596b]">
      <Avatar seed={account.avatar} className="size-7" />
      <span>{t.as(account.name)}</span>
      <button type="button" onClick={() => { setError(null); setDraft(account); }} className={`${SMALL} text-[#0f5f78] underline`}>{t.rename}</button>
      {/* Outside the page's own form, because a form cannot hold another one. */}
      {draft && createPortal(
        <Sheet onClose={() => setDraft(null)}>
          <form onSubmit={save} className="flex flex-col gap-4 text-ink">
            <h2 className="text-xl">{t.renameTitle}</h2>
            <ProfileField value={draft} onChange={setDraft} />
            {error && <p role="alert" className="text-[15px] font-bold text-wolf">✕ {common.errors[error as keyof typeof common.errors] ?? t.errors[error]}</p>}
            <div className="grid grid-cols-2 gap-3">
              <button type="button" disabled={busy} onClick={() => setDraft(null)} className="btn btn-line">{common.cancel}</button>
              <button disabled={busy || !draft.name.trim()} data-on={busy || undefined} className="btn btn-gold">{busy ? common.sending : t.save}</button>
            </div>
          </form>
        </Sheet>,
        document.body,
      )}
    </div>
  );
}

/** Changes at once, and changes back when the server says no. */
export function LikeButton({ kind, item, onChange, onFail, big = false }: {
  kind: Kind;
  item: { id: number; likes: number; liked: boolean };
  onChange: (like: { likes: number; liked: boolean }) => void;
  onFail: (error: BoardFailure) => void;
  big?: boolean;
}) {
  const { t } = useBoardText();
  const [busy, setBusy] = useState(false);
  const { likes, liked } = item;
  const flip = async () => {
    if (busy) return;
    setBusy(true);
    onChange({ liked: !liked, likes: likes + (liked ? -1 : 1) });
    const done = await setLike(kind, item.id, !liked);
    setBusy(false);
    if (done.ok) return;
    onChange({ liked, likes });
    onFail(done.error);
  };
  const look = big
    ? `btn border-2 ${liked ? 'border-wolf bg-wolf text-white' : 'border-[#0e1b2b] bg-white'}`
    : `${SMALL} whitespace-nowrap ${liked ? 'text-wolf underline' : 'text-[#42596b]'}`;
  return <button type="button" aria-pressed={liked} aria-busy={busy} onClick={flip} className={look}>{liked ? `${t.liked} ✓` : t.like} {likes}</button>;
}

export function DeleteButton({ kind, id, onDone, onFail }: { kind: Kind; id: number; onDone: () => void; onFail: (error: BoardFailure) => void }) {
  const { t } = useBoardText();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const close = useCallback(() => setAsking(false), []);
  const yes = async () => {
    setBusy(true);
    const done = await remove(kind, id);
    setBusy(false);
    if (done.ok) onDone();
    else onFail(done.error);
  };
  return (
    <>
      <button type="button" onClick={() => setAsking(true)} className={`${SMALL} text-[#42596b]`}>{t.delete}</button>
      {asking && <Confirm title={kind === 'posts' ? t.deletePost : t.deleteComment} text={kind === 'posts' ? t.deletePostText : t.deleteCommentText} yes={t.delete} no={t.keep} busy={busy} onYes={yes} onNo={close} />}
    </>
  );
}
