import { findBoard, roles } from '../../shared/boards.ts';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { artOf } from '../art.ts';
import { dayTexts, type DayStage } from '../day-text.ts';
import { isWaiting, Label } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { reviewTexts } from '../review-text.ts';
import { reviewLink, ShareButton } from '../ShareButton.tsx';
import { PhoneFrame } from '../ui.tsx';
import { BottomBar } from './BottomBar.tsx';
import type { PhoneProps } from './types.ts';

export type OverStage = Extract<DayStage, { kind: 'over' }>;
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function OverPhone({ room, live, waiting, error, send, stage, review }: PhoneProps & { stage: OverStage; review: string | null }) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const [manual, setManual] = useState(false);
  const { title, sub } = t.heading(stage);
  const mine = stage.players[room.me.seat! - 1]!;
  const name = (seat: number) => `${common.seatNo(seat)} ${room.seats[seat - 1]!.name}`;
  return (
    <PhoneFrame rose title={`${common.room} ${room.code}`} sub={t.ended}>
      <main className="flex flex-1 flex-col gap-3 px-5">
        <div>
          <h1 className="text-4xl">{title}</h1>
          <p className="mt-1 text-sm text-soft">{sub}</p>
        </div>
        <RoleGrid players={stage.players} />
        <section className="rounded-2xl bg-panel p-4 text-ink">
          <div className="flex items-start justify-between gap-3">
            <strong>{t.mvp} {stage.mvp.map(name).join(common.list)}</strong>
            <span className="flex-none text-right text-sm text-muted">
              {t.yourScore}
              <strong className="block text-2xl text-ink tabular-nums">{signed(mine.score)}</strong>
            </span>
          </div>
          <p className="mt-2 border-t-[1.5px] border-rule pt-2 text-sm text-muted">{mine.items.map((x) => `${t.points[x.key]} ${signed(x.points)}`).join(lang === 'zh' ? '，' : ', ')}</p>
        </section>
        <div className="flex-1" />
        <BottomBar live={live} waiting={waiting} error={error}>
          {!review && <button type="button" disabled className="btn btn-line">{reviewTexts[lang].saving}</button>}
          {review && (
            <>
              <div className="flex items-center gap-3">
                <Link to={`/g/${review}`} className="btn btn-line flex flex-1 items-center justify-center">{reviewTexts[lang].open}</Link>
                <ShareButton label={reviewTexts[lang].share} text={reviewTexts[lang].shareText(findBoard(room.board)!.name[lang], title)} url={reviewLink(review)} onManual={() => setManual(true)} />
              </div>
              {manual && <p className="select-all wrap-anywhere text-sm">{reviewLink(review)}</p>}
            </>
          )}
          <button type="button" disabled={!live || waiting.length > 0 || room.me.kind !== 'host'} onClick={() => send({ type: 'endGame' })} className="btn btn-gold">{room.me.kind === 'host' ? <Label sending={isWaiting(waiting, 'endGame')}>{t.again}</Label> : t.waitAgain}</button>
        </BottomBar>
      </main>
    </PhoneFrame>
  );
}

/** Everyone's role. The game is over, so nothing is secret any more. */
export function RoleGrid({ players, big = false }: { players: { seat: number; roles: string[] }[]; big?: boolean }) {
  const { lang, t } = useLang();
  return (
    <ul className={`grid gap-x-1 gap-y-3 rounded-2xl bg-panel p-4 text-center text-ink ${big ? 'grid-cols-6 text-lg' : `grid-cols-4 ${lang === 'zh' ? 'text-[13px]' : 'text-[11px]'}`}`}>
      {players.map((p) => {
        const wolf = p.roles.some((r) => roles[r]!.camp === 'wolf');
        return (
          <li key={p.seat} className="min-w-0">
            <span className={`mx-auto block rounded-full bg-contain bg-center bg-no-repeat ${wolf ? 'bg-[#f3bccb]' : 'bg-[#dcd5ea]'} ${big ? 'size-20' : 'size-13'}`} style={{ backgroundImage: `url(${artOf(p.roles.at(-1)!)})` }} />
            <strong>{t.seatNo(p.seat)}</strong> <span className={`break-keep ${wolf ? 'text-wolf' : ''}`}>{p.roles.map((r) => roles[r]!.name[lang]).join(' + ')}</span>
          </li>
        );
      })}
    </ul>
  );
}
