import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { findBoard } from '../shared/boards.ts';
import { HISTORY_DAYS, type PastGame } from '../shared/review.ts';
import { fetchHistory } from './api.ts';
import { boardTexts, whenText } from './board/text.ts';
import { dayTexts } from './day-text.ts';
import { useLang } from './i18n.tsx';
import { reviewTexts, roleNames } from './review-text.ts';

/** The games this account finished lately. Each one opens its review. */
export function PastGames({ onOpen }: { onOpen: () => void }) {
  const { lang, t: common } = useLang();
  const t = reviewTexts[lang];
  const [games, setGames] = useState<PastGame[] | 'offline' | null>(null);
  const load = () => {
    setGames(null);
    void fetchHistory().then(setGames);
  };
  useEffect(load, []);
  return (
    <section aria-labelledby="past-games" className="border-t border-rule pt-4">
      <h2 id="past-games" className="text-xl">{t.history(HISTORY_DAYS)}</h2>
      {games === null ? <p role="status" className="mt-2 text-sm text-muted">{boardTexts[lang].loading}</p>
        : games === 'offline' ? (
          <div className="mt-2 flex flex-col gap-3">
            <p role="alert" className="text-[15px] font-bold">{common.offlineError}</p>
            <button type="button" onClick={load} className="btn btn-line">{t.retry}</button>
          </div>
        ) : !games.length ? <p className="mt-2 text-sm text-muted">{t.noHistory}</p>
        : (
          <ul>
            {games.map(({ id, board, winner, endedAt, mine }) => (
              <li key={id} className="border-b border-rule last:border-0">
                <Link to={`/g/${id}`} onClick={onOpen} className="flex min-h-11 items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <strong className="block truncate">{findBoard(board)?.name[lang]}</strong>
                    <span className="block text-sm">{mine ? `${common.seatNo(mine.seat)} · ${roleNames(mine.roles, lang, board)}` : t.watched}</span>
                    <span className="block text-sm text-muted">{whenText(endedAt, lang)} · {dayTexts[lang].won[winner] ?? dayTexts[lang].wonOther}</span>
                  </div>
                  {mine && <strong className={`flex-none rounded px-2 py-0.5 text-sm ${mine.won ? 'bg-gold text-ink' : 'bg-black/35 text-soft'}`}>{mine.won ? t.won : t.lost}</strong>}
                </Link>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
