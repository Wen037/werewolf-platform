import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigationType, useSearchParams } from 'react-router-dom';
import { CATEGORIES, type Category, type PostSummary, type Sort } from '../../shared/posts.ts';
import { Avatar } from '../Avatar.tsx';
import { fetchPosts } from '../board/api.ts';
import { keepList, keptList } from '../board/kept.ts';
import { BoardFoot, BoardNav, Gate, LikeButton, useBoardText, useMe, useNote, useReturn, WIDE } from '../board/parts.tsx';
import { hasDraft, PostForm } from '../board/PostForm.tsx';
import { whenText } from '../board/text.ts';
import { Castle } from '../Castle.tsx';

/** The message board. The category and the order are in the address, so going back keeps them. */
export function BoardPage() {
  const { common, t } = useBoardText();
  const { me, unknown, reload } = useMe();
  const note = useNote(me);
  const { state } = useLocation();
  const back = useNavigationType() === 'POP';
  const [query, setQuery] = useSearchParams();
  const category = CATEGORIES.find((c) => c === query.get('in')) ?? null;
  const sort: Sort = query.get('sort') === 'top' ? 'top' : 'new';
  /** A finished game that someone wants to write about. */
  const about = query.get('game');
  const [kept] = useState(() => (back ? keptList(category, sort) : null));
  const [posts, setPosts] = useState<PostSummary[] | null>(kept?.posts ?? null);
  const [more, setMore] = useState(kept?.more ?? false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [writing, setWriting] = useState(() => about !== null || hasDraft());
  /** Only the latest request may fill the list. */
  const turn = useRef(0);

  const load = useCallback(async (after?: number) => {
    const mine = ++turn.current;
    setBusy(true);
    setFailed(false);
    if (after === undefined) setPosts(null);
    const got = await fetchPosts(category, sort, after);
    if (mine !== turn.current) return;
    setBusy(false);
    if (!got.ok) return setFailed(true);
    setPosts((had) => {
      const old = after === undefined ? [] : had ?? [];
      return [...old, ...got.value.posts.filter((p) => !old.some((o) => o.id === p.id))];
    });
    setMore(got.value.more);
  }, [category, sort]);
  const skip = useRef(kept !== null);
  useEffect(() => {
    if (skip.current) return;
    void load();
  }, [load]);
  // Only the first list can be a kept one. In a separate effect, so that React's double run in development skips twice.
  useEffect(() => {
    const timer = window.setTimeout(() => (skip.current = false));
    return () => window.clearTimeout(timer);
  }, []);
  useLayoutEffect(() => { window.scrollTo(0, kept?.scroll ?? 0); }, [kept]);

  const now = useRef({ category, sort, posts, more });
  useLayoutEffect(() => { now.current = { category, sort, posts, more }; });
  useLayoutEffect(() => () => {
    const { posts: shown, ...rest } = now.current;
    if (shown) keepList({ ...rest, posts: shown, scroll: window.scrollY });
  }, []);

  const deleted = !back && state?.deleted === true;
  useEffect(() => { if (deleted) note.say(t.deleted); }, [deleted, note.say, t]);
  useReturn(() => {
    if (unknown || !me?.account) void reload();
  });

  const saved = () => {
    note.say(t.saved);
    void reload();
    void load();
  };
  const go = (c: Category | null, s: Sort) => setQuery({ ...(c && { in: c }), ...(s === 'top' && { sort: s }) }, { replace: true });
  const posted = () => {
    setWriting(false);
    note.say(t.posted);
    if (category || sort === 'top' || about) go(null, 'new');
    else void load();
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#eff5f6] text-[#0e1b2b]">
      <title>{`${t.board} · ${common.brand}`}</title>
      {note.view}
      <Castle className="flex-none">
        <BoardNav me={me} onSaved={saved} />
        <div className={`${WIDE} flex flex-wrap items-end justify-between gap-x-10 pt-6`}>
          <div className="min-w-0 flex-[1_1_300px] pb-6 [text-shadow:0_1px_3px_#04142a,0_0_14px_#04142a] md:pb-10">
            <h1 className="text-5xl md:text-8xl">{t.title}</h1>
          </div>
          <div aria-hidden className="flex h-44 items-end md:h-72">
            <img src="/art/beauty.webp" alt="" className="sway h-[88%] [--depth:2vw]" />
            <img src="/art/wolfking.webp" alt="" className="sway h-full [--depth:4vw]" />
          </div>
        </div>
      </Castle>

      <main className={`${WIDE} flex-1 pt-8 pb-20`}>
        <div className="flex flex-wrap items-center justify-between gap-x-5 border-b-2 border-[#0e1b2b]">
          <div role="group" aria-label={t.category} className="flex flex-wrap">
            {[null, ...CATEGORIES].map((c) => (
              <button key={c ?? 'all'} type="button" aria-pressed={c === category} onClick={() => go(c, sort)} className={`min-h-12 border-b-4 px-2.5 ${c === category ? 'border-gold font-bold' : 'border-transparent text-[#33495b]'}`}>{c ? t.categories[c] : t.all}</button>
            ))}
          </div>
          <div role="group" className="flex text-[15px]">
            {(['new', 'top'] as const).map((s) => (
              <button key={s} type="button" aria-pressed={s === sort} onClick={() => go(category, s)} className={`min-h-11 px-2 ${s === sort ? 'font-bold underline decoration-2 underline-offset-4' : 'text-[#33495b]'}`}>{s === 'new' ? t.newest : t.top}</button>
            ))}
          </div>
        </div>

        {/* The height is kept while it is unknown who is signed in, so the list does not jump. */}
        <div className="flex min-h-40 flex-col justify-center py-6">
          <Gate me={me} unknown={unknown} retry={reload}>
            {writing ? (
              <PostForm account={me?.account!} about={about} from={category} onRenamed={saved} onPosted={posted} onClose={() => setWriting(false)} />
            ) : (
              <button type="button" onClick={() => setWriting(true)} className="group mx-auto flex flex-col items-center gap-2 px-4 font-bold">
                <span aria-hidden className="grid size-16 place-items-center rounded-full bg-gold text-[#0e1b2b] shadow-[0_6px_18px_rgb(14_27_43/0.28)] ring-6 ring-gold/25 transition group-hover:scale-105 group-hover:ring-gold/45">
                  <svg viewBox="0 0 24 24" className="size-8 fill-none stroke-current stroke-[2.6] [stroke-linecap:round]"><path d="M12 4.5v15M4.5 12h15" /></svg>
                </span>
                <span className="pt-1">{t.post}</span>
              </button>
            )}
          </Gate>
        </div>

        {posts?.map((p) => (
          <PostRow key={p.id} post={p} onLike={(like) => setPosts((all) => all && all.map((x) => (x.id === p.id ? { ...x, ...like } : x)))} onFail={note.fail} />
        ))}
        {!posts && busy && <p role="status" className="py-10 text-center text-[#42596b]">{t.loading}</p>}
        {failed && (
          <div role="alert" className="flex flex-col items-center gap-4 py-8 text-center">
            <p className="font-bold text-wolf">✕ {common.offlineError}</p>
            <button type="button" onClick={() => void load(posts?.at(-1)?.id)} className="btn btn-line">{t.retry}</button>
          </div>
        )}
        {posts && more && !failed && <button type="button" disabled={busy} onClick={() => void load(posts.at(-1)!.id)} className="btn btn-line mt-6 w-full">{busy ? t.loading : t.more}</button>}
      </main>
      <BoardFoot />
    </div>
  );
}

function PostRow({ post: p, onLike, onFail }: { post: PostSummary; onLike: (like: { likes: number; liked: boolean }) => void; onFail: Parameters<typeof LikeButton>[0]['onFail'] }) {
  const { lang, t } = useBoardText();
  return (
    <article className="flex gap-4 border-b-[1.5px] border-[#c2d3d9] py-5">
      <Avatar seed={p.avatar} className="size-11 flex-none sm:size-14" />
      <div className="min-w-0 flex-1">
        <h2 className="font-sans text-xl leading-snug font-bold wrap-anywhere"><Link to={`/board/${p.id}`}>{p.title}</Link></h2>
        {p.body && <p className="mt-1 line-clamp-3 wrap-anywhere text-[#33495b]">{p.body}</p>}
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm text-[#42596b]"><strong className="text-wolf">{t.categories[p.category]}</strong><span>{p.name}</span><span>{whenText(p.at, lang)}</span></p>
      </div>
      <div className="flex flex-none flex-col items-end justify-between">
        <span className="text-sm whitespace-nowrap text-[#42596b]"><strong className="text-[22px] text-[#0e1b2b] tabular-nums">{p.comments}</strong> {t.repliesUnit(p.comments)}</span>
        <LikeButton kind="posts" item={p} onChange={onLike} onFail={onFail} />
      </div>
    </article>
  );
}
