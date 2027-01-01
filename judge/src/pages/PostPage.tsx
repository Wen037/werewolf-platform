import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { MyAccount } from '../../shared/protocol.ts';
import { findBoard, nameOn, roles } from '../../shared/boards.ts';
import { COMMENT_MAX, type Comment, type Played, type PostPage as Page } from '../../shared/posts.ts';
import type { Review } from '../../shared/review.ts';
import { fetchReview } from '../api.ts';
import { Avatar } from '../Avatar.tsx';
import { addComment, fetchPost, type BoardFailure } from '../board/api.ts';
import { BoardFoot, BoardNav, DeleteButton, Gate, LikeButton, PostingAs, SMALL, useBoardText, useDraft, useMe, useNote, useReturn, WIDE } from '../board/parts.tsx';
import { updateKept } from '../board/kept.ts';
import { whenText } from '../board/text.ts';
import { dayTexts } from '../day-text.ts';
import { RoleGrid } from '../phone/OverPhone.tsx';
import { reviewTexts } from '../review-text.ts';
import { GameLog } from './ReviewPage.tsx';

/** One post with its floors, next to the review of the game it is about. */
export function PostPage() {
  const id = useParams().id!;
  const { lang, common, t } = useBoardText();
  const navigate = useNavigate();
  const { me, unknown, reload } = useMe();
  const note = useNote(me);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<BoardFailure | null>(null);
  /** The reply inside a floor that is being answered. */
  const [answering, setAnswering] = useState<number | null>(null);

  const load = useCallback(async () => {
    const got = await fetchPost(id);
    if (got.ok) setPage(got.value);
    setError(got.ok ? null : got.error);
  }, [id]);
  useEffect(() => void load(), [load]);
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  useEffect(() => { if (page) updateKept({ ...page.post, comments: page.comments.length }); }, [page]);
  useReturn(() => {
    if (unknown || !me?.account) void reload();
  });

  const sent = async () => {
    await load();
    setAnswering(null);
    note.say(t.sent);
  };
  const saved = () => {
    note.say(t.saved);
    void reload();
    void load();
  };
  const seatText = (p: Played | null) => p && `${common.seatNo(p.seat)}${lang === 'zh' ? '，' : ', '}${p.roles.map((r) => roles[r] ? nameOn(r, p.board, lang) : r).join(' + ')}`;
  const post = page?.post;
  const replies = new Map<number, Comment[]>();
  for (const c of page?.comments ?? []) {
    if (c.top) continue;
    const group = replies.get(c.floor);
    if (group) group.push(c);
    else replies.set(c.floor, [c]);
  }
  /** What stands under the words of a floor, and of a reply inside one. */
  const tools = (c: Comment) => (
    <>
      <div className="flex flex-wrap items-center gap-x-4 text-sm text-[#a9c0cb]">
        <span>{c.top && `${t.floor(c.floor)} · `}{whenText(c.at, lang)}</span>
        <LikeButton kind="comments" item={c} onChange={(like) => setPage((p) => p && { ...p, comments: p.comments.map((x) => (x.id === c.id ? { ...x, ...like } : x)) })} onFail={note.fail} />
        {me?.account && <button type="button" aria-expanded={answering === c.id} onClick={() => setAnswering(answering === c.id ? null : c.id)} className={`${SMALL} ${answering === c.id ? 'text-gold underline' : 'text-[#eff5f6]'}`}>{t.reply}</button>}
        {c.canDelete && <DeleteButton kind="comments" id={c.id} floor={c.top ? c.floor : undefined} onDone={() => { note.say(t.deleted); void load(); }} onFail={note.fail} />}
      </div>
      {me?.account && answering === c.id && <ReplyForm post={post!.id} to={c} onSent={sent} onClose={() => setAnswering(null)} />}
    </>
  );
  const who = (c: Comment): ReactNode => <><strong>{c.name}</strong>{(c.op || c.played) && <span className={`text-sm ${c.op ? 'text-wolf' : 'text-[#a9c0cb]'}`}>{[c.op && t.op, seatText(c.played)].filter(Boolean).join(' · ')}</span>}</>;

  return (
    <div className="flex min-h-dvh flex-col dark-page text-[17px] leading-relaxed text-[#eff5f6]">
      <title>{`${post?.title ?? t.board} · ${common.brand}`}</title>
      {note.view}
      <div className="bg-[#081a33]"><BoardNav me={me} onSaved={saved} /></div>
      <div className={`${WIDE} flex flex-1 flex-wrap items-start gap-x-16 gap-y-12 pt-5 pb-20`}>
        <main className="min-w-0 flex-[3_1_540px] max-md:basis-full">
          <div className="flex items-center justify-between gap-4">
            <Link to="/board" className={`${SMALL} text-[#7fd0e6] underline`}>{t.back}</Link>
            <Link to="/board" state={{ write: true }} className="btn-gold flex min-h-11 items-center rounded-[10px] px-4 text-[15px] font-bold whitespace-nowrap">{t.newPost}</Link>
          </div>
          {!page && !error && <p role="status" className="py-10 text-center text-[#a9c0cb]">{t.loading}</p>}
          {!page && error && (
            <div role="alert" className="flex flex-col items-center gap-4 py-12 text-center">
              <h1 className="text-3xl">{error === 'gone' ? t.gone : common.offlineError}</h1>
              {error === 'gone' ? <p>{t.goneText}</p> : <button type="button" onClick={() => void load()} className="btn btn-line">{t.retry}</button>}
            </div>
          )}
          {page && post && (
            <>
              <h1 className="mt-2 text-3xl leading-tight wrap-anywhere md:text-5xl md:leading-tight">{post.title}</h1>
              <div className="mt-4 flex items-center gap-3 leading-snug">
                <Avatar seed={post.avatar} className="size-13 flex-none" />
                <div>
                  <strong>{post.name}</strong> <span className="ml-2 text-sm text-wolf">{t.op}</span>
                  <p className="text-sm text-[#a9c0cb]">{[t.floor(1), t.categories[post.category], seatText(post.played), whenText(post.at, lang)].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              {post.body && <p className="mt-5 max-w-[38em] wrap-anywhere whitespace-pre-wrap">{post.body}</p>}
              <div className="mt-6 flex items-center gap-5">
                <LikeButton big kind="posts" item={post} onChange={(like) => setPage((p) => p && { ...p, post: { ...p.post, ...like } })} onFail={note.fail} />
                {post.canDelete && <DeleteButton kind="posts" id={post.id} onDone={() => navigate('/board', { replace: true, state: { deleted: true } })} onFail={note.fail} />}
              </div>

              <h2 className="mt-12 text-[28px]">{t.talk} <span className="font-sans text-[17px] font-normal text-[#a9c0cb]">{page.comments.length ? t.count(page.comments.length) : ''}</span></h2>
              {!page.comments.length && <p className="py-4 text-[#a9c0cb]">{t.firstReply}</p>}
              {page.comments.filter((c) => c.top).map((c) => {
                const inside = replies.get(c.floor) ?? [];
                return (
                  <article key={c.id} aria-label={t.floor(c.floor)} className="flex gap-4 border-b-[1.5px] border-white/15 py-5">
                    <Avatar seed={c.avatar} className="size-11 flex-none" />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-baseline gap-x-3">{who(c)}</p>
                      <p className="mt-1 max-w-[38em] wrap-anywhere whitespace-pre-wrap">{c.body}</p>
                      {tools(c)}
                      {inside.length > 0 && (
                        <ul className="mt-2 flex flex-col gap-3 rounded-lg bg-white/8 px-3.5 pt-3 pb-1 text-base max-sm:-ml-15">
                          {inside.map((x) => (
                            <li key={x.id} className="flex gap-2.5">
                              <Avatar seed={x.avatar} className="size-7 flex-none" />
                              <div className="min-w-0 flex-1">
                                <p className="flex flex-wrap items-baseline gap-x-2">{who(x)}{x.to !== null && <span className="text-[#a9c0cb]">{t.answers} {x.to}</span>}</p>
                                <p className="wrap-anywhere whitespace-pre-wrap">{x.body}</p>
                                {tools(x)}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </article>
                );
              })}

              <div className="mt-7">
                <Gate me={me} unknown={unknown} retry={reload}>
                  <ReplyForm key={id} post={post.id} as={me?.account} onSaved={saved} onSent={sent} />
                </Gate>
              </div>
            </>
          )}
        </main>
        {post?.game && <GameBeside id={post.game} />}
      </div>
      <BoardFoot />
    </div>
  );
}

/** Writes a new floor, or answers `to` inside its floor. */
function ReplyForm({ post, to, as, onSaved, onSent, onClose }: { post: number; to?: Comment; as?: MyAccount | null; onSaved?: () => void; onSent: () => Promise<void>; onClose?: () => void }) {
  const { common, t } = useBoardText();
  const { draft: { text }, change, clear } = useDraft(`draft:reply:${post}${to ? `:${to.id}` : ''}`, { text: '' });
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<BoardFailure | 'needBody' | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const inside = to !== undefined;
  useEffect(() => { if (inside) box.current?.focus(); }, [inside]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      box.current?.focus();
      return setRefused('needBody');
    }
    setBusy(true);
    setRefused(null);
    const done = await addComment(post, text, to?.id ?? null);
    if (done.ok) {
      clear();
      await onSent();
    } else setRefused(done.error);
    setBusy(false);
  };
  return (
    <form onSubmit={send} className={`flex flex-col gap-3 glass ${inside ? 'my-2 p-3.5' : 'p-5'}`}>
      {as && onSaved && <PostingAs account={as} onSaved={onSaved} />}
      <label className="font-bold">
        {to ? t.replyTo(to.name) : t.write}
        <textarea ref={box} value={text} rows={inside ? 2 : 3} maxLength={COMMENT_MAX} placeholder={t.writeHint} aria-invalid={refused === 'needBody'} onChange={(e) => { change({ text: e.target.value }); setRefused(null); }} className="field mt-1 py-2 font-normal" />
      </label>
      {refused && <p role="alert" className="font-bold text-wolf">✕ {refused === 'needBody' ? t.needBody : t.errors[refused]}</p>}
      <div className="flex justify-end gap-3">
        {onClose && <button type="button" disabled={busy} onClick={onClose} className="btn whitespace-nowrap">{common.cancel}</button>}
        <button disabled={busy} data-on={busy || undefined} className={`btn btn-gold ${inside ? 'min-w-24' : 'min-w-32'}`}>{busy ? common.sending : t.send}</button>
      </div>
    </form>
  );
}

function GameBeside({ id }: { id: string }) {
  const { lang, common, t } = useBoardText();
  const [review, setReview] = useState<Review | null>(null);
  useEffect(() => void fetchReview(id).then((r) => setReview(r === 'offline' ? null : r)), [id]);
  if (!review) return null;
  const words = dayTexts[lang];
  return (
    <aside aria-label={t.gameReview} className="flex min-w-0 flex-[2_1_340px] flex-col gap-4 glass bg-[#081a33] p-5 text-base text-[#eff5f6] max-md:basis-full">
      <div>
        <p className="text-[15px] text-[#bcd3dc]">{common.room} {review.code} · {findBoard(review.board)?.name[lang]}</p>
        <h2 className="text-3xl">{words.won[review.winner] ?? words.wonOther}</h2>
        <p className="text-[15px] text-[#bcd3dc]">{reviewTexts[lang].day(review.lastDay)}</p>
      </div>
      <GameLog review={review} />
      <RoleGrid players={review.players} board={review.board} />
      <Link to={`/g/${id}`} className="btn btn-line flex items-center justify-center">{t.openReview}</Link>
    </aside>
  );
}
