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
  const [playing, setPlaying] = useState(kept?.playing ?? false);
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
    setPlaying(got.value.playing);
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

  const now = useRef({ category, sort, posts, more, playing });
  useLayoutEffect(() => { now.current = { category, sort, posts, more, playing }; });
  useLayoutEffect(() => () => {
    const { posts: shown, ...rest } = now.current;
    if (shown) keepList({ ...rest, posts: shown, scroll: window.scrollY });
  }, []);

  const deleted = !back && state?.deleted === true;
  useEffect(() => { if (deleted) note.say(t.deleted); }, [deleted, note.say, t]);
  useReturn(() => {
    if (unknown || !me?.account) void reload();
    if (playing) void fetchPosts(null, 'new').then((got) => got.ok && setPlaying(got.value.playing));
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
            <p className="mt-3 max-w-md text-lg">{t.intro}</p>
          </div>
          <div aria-hidden className="flex h-44 items-end md:h-72">
            <img src="/art/beauty.webp" alt="" className="sway h-[88%] [--depth:2vw]" />
            <img src="/art/wolfking.webp" alt="" className="sway h-full [--depth:4vw]" />
          </div>
        </div>
      </Castle>

      <div className={`${WIDE} flex flex-1 flex-wrap items-start gap-x-14 gap-y-10 pt-8 pb-20`}>
        <main className="min-w-0 flex-[999_1_560px] max-md:basis-full">
          <Gate me={me} unknown={unknown} retry={reload} playing={playing}>
            {writing ? (
              <PostForm account={me?.account!} about={about} from={category} onRenamed={saved} onPosted={posted} onClose={() => setWriting(false)} />
            ) : (
              <button type="button" onClick={() => setWriting(true)} className="min-h-15 w-full cursor-text rounded-[10px] border-2 border-[#0e1b2b] bg-white px-5 text-left text-[17px] text-[#42596b]">{t.ask}</button>
            )}
          </Gate>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-x-5 border-b-2 border-[#0e1b2b]">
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

          {posts?.map((p) => (
            <PostRow key={p.id} post={p} onLike={(like) => setPosts((all) => all && all.map((x) => (x.id === p.id ? { ...x, ...like } : x)))} onFail={note.fail} />
          ))}
          {posts?.length === 0 && <p className="py-10 text-center text-[#42596b]">{t.none}</p>}
          {!posts && busy && <p role="status" className="py-10 text-center text-[#42596b]">{t.loading}</p>}
          {failed && (
            <div role="alert" className="flex flex-col items-center gap-4 py-8 text-center">
              <p className="font-bold text-wolf">✕ {common.offlineError}</p>
              <button type="button" onClick={() => void load(posts?.at(-1)?.id)} className="btn btn-line">{t.retry}</button>
            </div>
          )}
          {posts && more && !failed && <button type="button" disabled={busy} onClick={() => void load(posts.at(-1)!.id)} className="btn btn-line mt-6 w-full">{busy ? t.loading : t.more}</button>}
        </main>

        <aside className="relative min-w-0 flex-[1_1_280px] overflow-hidden rounded-xl bg-[#081a33] p-6 pb-36 text-[#eff5f6]">
          <h2 className="text-2xl">{t.hush}</h2>
          <p className="mt-2">{t.hushText}</p>
          <img src="/art/dog.webp" alt="" className="absolute right-3 -bottom-9 h-44" />
        </aside>
      </div>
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
