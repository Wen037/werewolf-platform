import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { findBoard, roles } from '../../shared/boards.ts';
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

/** One post with its replies, next to the review of the game it is about. */
export function PostPage() {
  const id = useParams().id!;
  const { lang, common, t } = useBoardText();
  const navigate = useNavigate();
  const { me, unknown, reload } = useMe();
  const note = useNote(me);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState<BoardFailure | null>(null);
  const { draft: { text }, change, clear } = useDraft(`draft:reply:${id}`, { text: '' });
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<BoardFailure | 'needBody' | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);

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
    if (page?.playing) void load();
  });

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      box.current?.focus();
      return setRefused('needBody');
    }
    setBusy(true);
    setRefused(null);
    const done = await addComment(page!.post.id, text, replyTo?.id ?? null);
    if (done.ok) await load();
    setBusy(false);
    if (!done.ok) return setRefused(done.error);
    clear();
    setReplyTo(null);
    note.say(t.sent);
  };
  const saved = () => {
    note.say(t.saved);
    void reload();
    void load();
  };
  const reply = (c: Comment) => {
    setReplyTo(c);
    box.current?.focus();
  };
  const seatText = (p: Played | null) => p && `${common.seatNo(p.seat)}${lang === 'zh' ? '，' : ', '}${p.roles.map((r) => roles[r]?.name[lang] ?? r).join(' + ')}`;
  const post = page?.post;

  return (
    <div className="flex min-h-dvh flex-col bg-[#eff5f6] text-[17px] leading-relaxed text-[#0e1b2b]">
      <title>{`${post?.title ?? t.board} · ${common.brand}`}</title>
      {note.view}
      <div className="bg-[#081a33]"><BoardNav me={me} onSaved={saved} /></div>
      <div className={`${WIDE} flex flex-1 flex-wrap items-start gap-x-16 gap-y-12 pt-5 pb-20`}>
        <main className="min-w-0 flex-[3_1_540px] max-md:basis-full">
          <Link to="/board" className={`${SMALL} text-[#0f5f78] underline`}>{t.back}</Link>
          {!page && !error && <p role="status" className="py-10 text-center text-[#42596b]">{t.loading}</p>}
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
                  <strong>{post.name}</strong>
                  <p className="text-sm text-[#42596b]">{[t.categories[post.category], seatText(post.played), whenText(post.at, lang)].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              {post.body && <p className="mt-5 max-w-[38em] wrap-anywhere whitespace-pre-wrap">{post.body}</p>}
              <div className="mt-6 flex items-center gap-5">
                <LikeButton big kind="posts" item={post} onChange={(like) => setPage((p) => p && { ...p, post: { ...p.post, ...like } })} onFail={note.fail} />
                {post.canDelete && <DeleteButton kind="posts" id={post.id} onDone={() => navigate('/board', { replace: true, state: { deleted: true } })} onFail={note.fail} />}
              </div>

              <h2 className="mt-12 text-[28px]">{t.talk} <span className="font-sans text-[17px] font-normal text-[#42596b]">{page.comments.length ? t.count(page.comments.length) : ''}</span></h2>
              {!page.comments.length && <p className="py-4 text-[#42596b]">{t.firstReply}</p>}
              {page.comments.map((c) => (
                <article key={c.id} className="flex gap-4 border-b-[1.5px] border-[#c2d3d9] py-5">
                  <Avatar seed={c.avatar} className="size-11 flex-none" />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-3"><strong>{c.name}</strong><span className={`text-sm ${c.op ? 'text-wolf' : 'text-[#42596b]'}`}>{[c.op && t.op, seatText(c.played)].filter(Boolean).join(' · ')}</span></p>
                    {c.quote && <p className="mt-2 line-clamp-3 rounded-lg bg-[#dce8eb] px-3.5 py-2 text-[15px] wrap-anywhere text-[#33495b]">{c.quote.name}{lang === 'zh' ? '：' : ': '}{c.quote.body ?? t.quoteGone}</p>}
                    <p className="mt-1 max-w-[38em] wrap-anywhere whitespace-pre-wrap">{c.body}</p>
                    <div className="flex flex-wrap items-center gap-x-4 text-sm text-[#42596b]">
                      <span>{whenText(c.at, lang)}</span>
                      <LikeButton kind="comments" item={c} onChange={(like) => setPage((p) => p && { ...p, comments: p.comments.map((x) => (x.id === c.id ? { ...x, ...like } : x)) })} onFail={note.fail} />
                      {me?.account && !page.playing && <button type="button" onClick={() => reply(c)} className={`${SMALL} text-[#0e1b2b]`}>{t.reply}</button>}
                      {c.canDelete && <DeleteButton kind="comments" id={c.id} onDone={() => { if (replyTo?.id === c.id) setReplyTo(null); note.say(t.deleted); void load(); }} onFail={note.fail} />}
                    </div>
                  </div>
                </article>
              ))}

              <div className="mt-7">
                <Gate me={me} unknown={unknown} retry={reload} playing={page.playing}>
                  <form onSubmit={send} className="flex flex-col gap-3 rounded-[10px] border-2 border-[#0e1b2b] bg-white p-5">
                    {me?.account && <PostingAs account={me.account} onSaved={saved} />}
                    <label className="font-bold">
                      {replyTo ? t.replyTo(replyTo.name) : t.write}
                      <textarea ref={box} value={text} rows={3} maxLength={COMMENT_MAX} placeholder={t.writeHint} aria-invalid={refused === 'needBody'} onChange={(e) => { change({ text: e.target.value }); setRefused(null); }} className="field mt-1 py-2 font-normal" />
                    </label>
                    {refused && <p role="alert" className="font-bold text-wolf">✕ {refused === 'needBody' ? t.needBody : t.errors[refused]}</p>}
                    <div className="flex justify-end gap-3">
                      {replyTo && <button type="button" disabled={busy} onClick={() => setReplyTo(null)} className="btn">{t.stopReply}</button>}
                      <button disabled={busy} data-on={busy || undefined} className="btn btn-gold min-w-32">{busy ? common.sending : t.send}</button>
                    </div>
                  </form>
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

function GameBeside({ id }: { id: string }) {
  const { lang, common, t } = useBoardText();
  const [review, setReview] = useState<Review | null>(null);
  useEffect(() => void fetchReview(id).then((r) => setReview(r === 'offline' ? null : r)), [id]);
  if (!review) return null;
  const words = dayTexts[lang];
  return (
    <aside aria-label={t.gameReview} className="flex min-w-0 flex-[2_1_340px] flex-col gap-4 rounded-xl bg-[#081a33] p-5 text-base text-[#eff5f6] max-md:basis-full">
      <div>
        <p className="text-[15px] text-[#bcd3dc]">{common.room} {review.code} · {findBoard(review.board)?.name[lang]}</p>
        <h2 className="text-3xl">{words.won[review.winner] ?? words.wonOther}</h2>
        <p className="text-[15px] text-[#bcd3dc]">{reviewTexts[lang].day(review.lastDay)}</p>
      </div>
      <GameLog review={review} />
      <RoleGrid players={review.players} />
      <Link to={`/g/${id}`} className="btn btn-line flex items-center justify-center">{t.openReview}</Link>
    </aside>
  );
}
