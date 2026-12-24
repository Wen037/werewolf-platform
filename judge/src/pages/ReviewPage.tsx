import { useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { findBoard } from '../../shared/boards.ts';
import { GUEST_DAYS, type Review } from '../../shared/review.ts';
import { fetchReview } from '../api.ts';
import { Avatar } from '../Avatar.tsx';
import { dayTexts } from '../day-text.ts';
import { useLang } from '../i18n.tsx';
import { RoleGrid, signed } from '../phone/OverPhone.tsx';
import { linesOf, reviewTexts, type Line } from '../review-text.ts';
import { reviewLink, ShareButton } from '../ShareButton.tsx';
import { Loading, Notice, PhoneFrame } from '../ui.tsx';

/** A finished game, for anyone who has the link. */
export function ReviewPage() {
  const id = useParams().id!;
  const { lang, t } = useLang();
  const [review, setReview] = useState<Review | null | 'offline' | undefined>(undefined);
  useEffect(() => {
    let left = false;
    void fetchReview(id).then((r) => left || setReview(r));
    return () => { left = true; };
  }, [id]);

  if (review === undefined) return <Loading />;
  if (review === 'offline') return <Notice text={t.offlineError}><button type="button" onClick={() => location.reload()} className="btn btn-gold">{reviewTexts[lang].retry}</button></Notice>;
  if (!review) return <Notice text={`${reviewTexts[lang].gone}${lang === 'zh' ? '。' : '. '}${reviewTexts[lang].goneText}`}><Link to="/" className="btn btn-gold">{t.home}</Link></Notice>;
  return <Game id={id} review={review} />;
}

function Game({ id, review }: { id: string; review: Review }) {
  const { lang, t: common } = useLang();
  const t = reviewTexts[lang];
  const day = dayTexts[lang];
  const [manual, setManual] = useState(false);
  const board = findBoard(review.board)!.name[lang];
  // Games from before this rule can have several.
  const oneMvp = review.players.filter((p) => p.mvp).length === 1;
  const result = day.won[review.winner] ?? day.wonOther;
  const date = new Date(review.endedAt).toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-SG', { year: 'numeric', month: 'long', day: 'numeric' });
  return (
    <PhoneFrame
      rose
      title={t.title}
      sub={board}
      action={<ShareButton label={t.share} text={t.shareText(board, result)} url={reviewLink(id)} onManual={() => setManual(true)} />}
    >
      {/* The page names people, so it stays out of search engines. */}
      <meta name="robots" content="noindex" />
      <title>{`${t.title} · ${board} · ${common.brand}`}</title>
      <main className="flex flex-1 flex-col gap-4 px-5 pb-6">
        <div className="[text-shadow:0_0_6px_#13112a,0_0_12px_#13112a]">
          <h1 className="text-4xl">{result}</h1>
          <p className="mt-1 text-sm text-soft">{date} · {t.day(review.lastDay)} · {common.room} {review.code}</p>
        </div>
        {manual && <p className="select-all wrap-anywhere text-sm">{reviewLink(id)}</p>}

        <GameLog review={review} />

        <h2 className="text-xl">{t.allRoles}</h2>
        <RoleGrid players={review.players} />

        <h2 className="text-xl">{t.scores}</h2>
        <ul className="rounded-2xl bg-panel px-4 text-ink">
          {[...review.players].sort((a, b) => b.score - a.score || a.seat - b.seat).map((p) => (
            <li key={p.seat} className="flex items-center gap-3 border-b-[1.5px] border-rule py-3 last:border-0">
              <Avatar seed={p.avatar} className="size-10 flex-none" />
              <div className="min-w-0 flex-1">
                <strong className="block truncate">{common.seatNo(p.seat)} {p.name}{p.mvp && oneMvp && <span className="ml-2 rounded bg-gold px-1.5 text-xs">{day.mvp}</span>}</strong>
                <span className="block text-sm text-muted">{p.items.map((x) => `${day.points[x.key] ?? x.key} ${signed(x.points)}`).join(lang === 'zh' ? '，' : ', ')}</span>
              </div>
              <strong className="flex-none text-xl tabular-nums">{signed(p.score)}</strong>
            </li>
          ))}
        </ul>
        {review.guest
          ? <p className="text-sm text-soft">{t.guest(GUEST_DAYS)}</p>
          : <Link to={`/board?game=${id}`} className="btn btn-line flex items-center justify-center bg-night/80">{t.discuss}</Link>}
        <Link to="/" className="btn btn-gold flex items-center justify-center">{t.play}</Link>
      </main>
    </PhoneFrame>
  );
}

/** What happened, one night and day at a time. */
export function GameLog({ review }: { review: Review }) {
  const { lang } = useLang();
  const t = reviewTexts[lang];
  const [shown, setShown] = useState(1);
  const days = Array.from({ length: Math.max(...review.events.map((e) => e.night ?? e.day ?? 1)) }, (_, i) => i + 1);
  const night = linesOf(review, { night: shown }, lang);
  const light = linesOf(review, { day: shown }, lang);

  return (
    <section className="overflow-hidden rounded-2xl bg-panel text-ink">
      <div className="flex overflow-x-auto bg-ink">
        {days.map((n) => (
          <button key={n} type="button" aria-pressed={shown === n} onClick={() => setShown(n)} className={`min-h-12 min-w-20 flex-1 px-3 text-sm font-bold whitespace-nowrap ${shown === n ? 'bg-[#2f2656] text-gold' : 'text-soft'}`}>{t.day(n)}</button>
        ))}
      </div>
      <Part title={t.night(shown)} lines={night} empty={t.quiet} dark />
      {light.length > 0 && <Part title={t.day(shown)} lines={light} empty="" />}
    </section>
  );
}

function Part({ title, lines, empty, dark = false }: { title: string; lines: Line[]; empty: ReactNode; dark?: boolean }) {
  return (
    <div className={`p-4 ${dark ? 'bg-[#2f2656] text-panel' : ''}`}>
      <h3 className={`text-sm font-bold ${dark ? 'text-soft' : 'text-muted'}`}>{title}</h3>
      {!lines.length && <p className="mt-2">{empty}</p>}
      <dl className="mt-2 flex flex-col gap-2">
        {lines.map(({ who, text }, i) => (
          <div key={i} className={who ? 'grid grid-cols-[96px_1fr] gap-3' : ''}>
            {who && <dt className={dark ? 'text-soft' : 'text-muted'}>{who}</dt>}
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
