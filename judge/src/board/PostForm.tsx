import { useEffect, useRef, useState, type FormEvent } from 'react';
import { findBoard } from '../../shared/boards.ts';
import type { MyAccount } from '../../shared/protocol.ts';
import { BODY_MAX, CATEGORIES, TITLE_MAX, type Category, type MyGame } from '../../shared/posts.ts';
import { addPost, fetchMyGames, type BoardFailure } from './api.ts';
import { PostingAs, useBoardText, useDraft } from './parts.tsx';
import { whenText } from './text.ts';

const KEY = 'draft:post';
export const hasDraft = () => sessionStorage.getItem(KEY) !== null;

/** `about` is the game that the person came from, and `from` the category they were reading. */
export function PostForm({ account, about, from, onRenamed, onPosted, onClose }: { account: MyAccount; about: string | null; from: Category | null; onRenamed: () => void; onPosted: () => void; onClose: () => void }) {
  const { lang, common, t } = useBoardText();
  const { draft, change, clear } = useDraft<{ title: string; body: string; category: Category | null; game: string | null }>(KEY, { title: '', body: '', category: null, game: null });
  const { title, body } = draft;
  // An unsent post may still be in a category that is gone.
  const category = CATEGORIES.find((c) => c === draft.category) ?? from ?? 'chat';
  const wanted = draft.game ?? about;
  const [games, setGames] = useState<MyGame[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<BoardFailure | 'needTitle' | null>(null);
  // Only one's own games can be added.
  const game = games.find((g) => g.id === wanted)?.id ?? '';
  const titleRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
    void fetchMyGames().then((found) => found.ok && setGames(found.value));
  }, []);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      titleRef.current?.focus();
      return setError('needTitle');
    }
    setBusy(true);
    setError(null);
    const done = await addPost({ category, title, body, game: game || null });
    setBusy(false);
    if (!done.ok) return setError(done.error);
    clear();
    onPosted();
  };

  return (
    <form onSubmit={send} className="flex flex-col gap-4 rounded-[10px] border-2 border-[#0e1b2b] bg-white p-5">
      <PostingAs account={account} onSaved={onRenamed} />
      <div role="group" aria-label={t.category} className="flex flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={c === category} onClick={() => change({ category: c })} className={`min-h-11 rounded-lg border-[1.5px] border-[#0e1b2b] px-4 text-[15px] ${c === category ? 'bg-[#0e1b2b] font-bold text-white' : ''}`}>
            {t.categories[c]}{c === category && <span aria-hidden> ✓</span>}
          </button>
        ))}
      </div>
      <label className="font-bold">
        {t.postTitle}
        <input ref={titleRef} value={title} maxLength={TITLE_MAX} placeholder={t.postTitleHint} aria-invalid={error === 'needTitle'} onChange={(e) => { change({ title: e.target.value }); setError(null); }} className="field mt-1 font-normal" />
      </label>
      <label className="font-bold">
        {t.postBody}
        <textarea value={body} rows={5} maxLength={BODY_MAX} placeholder={category === 'bug' ? t.bugHint : t.postBodyHint} onChange={(e) => change({ body: e.target.value })} className="field mt-1 py-2 font-normal" />
      </label>
      {games.length > 0 && (
        <label className="font-bold">
          {t.game}
          <select value={game} onChange={(e) => change({ game: e.target.value })} className="field mt-1 font-normal">
            <option value="">{t.noGame}</option>
            {games.map((g) => <option key={g.id} value={g.id}>{`${findBoard(g.board)?.name[lang] ?? g.board} · ${common.room} ${g.code} · ${whenText(g.endedAt, lang)}`}</option>)}
          </select>
          {game && <span className="mt-1 block text-sm font-normal">{t.gameWarning}</span>}
        </label>
      )}
      {error && <p role="alert" className="font-bold text-wolf">✕ {error === 'needTitle' ? t.needTitle : t.errors[error]}</p>}
      <div className="flex justify-end gap-3">
        <button type="button" disabled={busy} onClick={onClose} className="btn">{common.cancel}</button>
        <button disabled={busy} data-on={busy || undefined} className="btn btn-gold min-w-32">{busy ? common.sending : t.post}</button>
      </div>
    </form>
  );
}
