import { useLayoutEffect, useRef, useState } from 'react';
import type { GameView, RecordEntry } from '../../shared/protocol.ts';
import { dayTexts } from '../day-text.ts';
import { useLang } from '../i18n.tsx';
import { noteOf, VoteList } from '../VoteList.tsx';

/** Where a player was reading further up. It outlives the stage, so the next one does not take the place away. */
let reading: { key: string; top: number; count: number } | null = null;

/** Closer than this to the end counts as being at the end. */
const NEAR = 24;

/** Everything the judge has told the whole table, newest at the bottom. */
export function PublicRecord({ game, day, me, fresh, dayFirst }: {
  game: GameView;
  day: number;
  me: number;
  /** So many entries at the end are being announced right now. */
  fresh: number;
  /** The game began by day, so night 1 comes after day 1. */
  dayFirst: boolean;
}) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const { record } = game;
  // On a new day everyone starts at the newest again.
  const key = `${game.at.split(':')[0]}:${me}:${day}`;
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(() => (reading?.key === key ? reading : null));
  const follow = useRef(!place);
  /** Where the record was last scrolled to. */
  const top = useRef(0);

  useLayoutEffect(() => {
    const el = box.current!;
    if (!follow.current && reading) el.scrollTop = reading.top;
    // Also when the box itself gets smaller, because buttons appear under it.
    const watch = new ResizeObserver(() => { if (follow.current) el.scrollTop = el.scrollHeight; });
    watch.observe(el);
    watch.observe(list.current!);
    return () => watch.disconnect();
  }, []);

  const scrolled = () => {
    const el = box.current!;
    const up = el.scrollTop < top.current;
    top.current = el.scrollTop;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR;
    // The list grew or the box shrank before this was called. Only scrolling up is leaving the end.
    if (follow.current && !near && !up) return toNewest();
    follow.current = near;
    reading = follow.current ? null : { key, top: el.scrollTop, count: place?.count ?? record.length };
    if (follow.current !== !place) setPlace(reading);
  };
  const toNewest = () => box.current!.scrollTo({ top: box.current!.scrollHeight });

  const days = Array.from({ length: day }, (_, i) => i + 1);
  return (
    <section aria-label={t.record} className="record relative min-h-28 w-full flex-1 text-left">
      <div ref={box} role="log" aria-label={t.record} tabIndex={0} onScroll={scrolled} className="absolute inset-0 overflow-y-auto overscroll-contain rounded-[inherit]">
        <div ref={list} className="flex flex-col gap-1.5 p-2">
          {days.map((d) => (
            <div key={d} className="contents">
              {!dayFirst ? <Divider night text={common.night(d)} /> : d > 1 && <Divider night text={common.night(d - 1)} />}
              <Divider text={t.day(d)} />
              {record.map((e, i) => e.day === d && line(e, i))}
            </div>
          ))}
          {!record.length && <p className="py-2 text-center text-[13px] text-soft">{t.recordEmpty}</p>}
        </div>
      </div>
      {place && (
        <button type="button" onClick={toNewest} className="absolute bottom-1.5 left-1/2 min-h-8 -translate-x-1/2 rounded-full bg-gold px-3 text-[13px] font-bold whitespace-nowrap text-ink shadow-lg after:absolute after:-inset-1.5">
          {record.length > place.count ? t.newer : t.toNewest}<span aria-hidden="true"> ↓</span>
        </button>
      )}
    </section>
  );

  function line(entry: RecordEntry, i: number) {
    const event = 'event' in entry ? entry.event : null;
    const votes = event && 'votes' in event ? event : null;
    const text = event ? t.newsShown(event) : 'order' in entry ? t.startsWith(entry.order) : 'tied' in entry ? t.tiedTalk(entry.tied) : 'back' in entry ? t.wentBack(entry.back) : '';
    return (
      <div key={i} data-entry data-fresh={i >= record.length - fresh || undefined} className="record-entry flex flex-col gap-1.5 px-2.5 py-1.5 text-[14px] leading-snug">
        {votes && <span className="text-[12px] text-soft">{t.voteName(votes)}</span>}
        {votes && <VoteList note={noteOf(game, entry.day, votes)} me={me} />}
        {text && <p className="wrap-anywhere">{seatsIn(text)}</p>}
      </div>
    );
  }

  /** Every number in the news is a seat. */
  function seatsIn(text: string) {
    return text.split(/(\d+(?: 号)?)/).map((part, i) => {
      if (i % 2 === 0) return part;
      const mine = parseInt(part) === me;
      return <strong key={i} className={mine ? 'text-[#6fe0a5]' : 'text-gold'}>{part}{mine && t.isYou}</strong>;
    });
  }
}

function Divider({ text, night = false }: { text: string; night?: boolean }) {
  return (
    <div className={`flex items-center gap-2 text-[12px] leading-4 font-bold ${night ? 'text-[#a89eca]' : 'text-gold'} before:h-px before:flex-1 before:bg-current before:opacity-35 after:h-px after:flex-1 after:bg-current after:opacity-35`}>{text}</div>
  );
}
