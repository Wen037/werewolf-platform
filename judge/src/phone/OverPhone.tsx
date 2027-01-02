import { findBoard } from '../../shared/boards.ts';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { SeatView } from '../../shared/protocol.ts';
import { keepFillKey } from '../api.ts';
import { Avatar } from '../Avatar.tsx';
import { dayTexts, type DayStage } from '../day-text.ts';
import { isWaiting, Label } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { manualTexts } from '../manual-text.ts';
import { isWolf, pointsText, reviewTexts, roleNames, signed } from '../review-text.ts';
import { reviewLink, ShareButton } from '../ShareButton.tsx';
import { PhoneFrame } from '../ui.tsx';
import { BottomBar } from './BottomBar.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

export type OverStage = Extract<DayStage, { kind: 'over' }>;

export function OverPhone({ room, live, waiting, error, send, stage, review, fill }: PhoneProps & { stage: OverStage; review: string | null; /** Lets this phone complete the review. */ fill?: string }) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const [manual, setManual] = useState(false);
  const { title, sub } = t.heading(stage);
  useEffect(() => { if (review && fill) keepFillKey(review, fill); }, [review, fill]);
  /** Undefined for someone who only watched. */
  const mine = stage.players.find((p) => p.seat === room.me.seat);
  const name = (seat: number) => `${common.seatNo(seat)} ${room.seats[seat - 1]!.name}`;
  return (
    <PhoneFrame rose title={`${common.room} ${room.code}`} sub={t.ended}>
      <main className="flex flex-1 flex-col gap-3 px-5">
        <div className="over-rose text-center">
          <h1 className={`text-[44px] leading-tight ${stage.winner === 'wolf' ? 'text-[#ff8ba3]' : 'text-gold'}`}>{title}</h1>
          <p className="text-sm">{sub}</p>
        </div>
        <RoleGrid players={withFaces(stage.players, room.seats)} board={room.board} mine={mine?.seat} />
        {stage.manual && <p className="over-rose text-center text-sm">{manualTexts[lang].over}</p>}
        {!stage.manual && (mine || stage.mvp.length === 1) && <section className="glass flex flex-col gap-2 p-4">
          {stage.mvp.length === 1 && (
            <strong className={`flex items-center gap-2 wrap-anywhere ${mine ? 'border-b border-white/15 pb-2' : ''}`}>
              <span className="rounded-full bg-gold px-2.5 py-0.5 text-[13px] text-ink">{t.mvp}</span>
              {name(stage.mvp[0]!)}
            </strong>
          )}
          {mine && <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <strong className="block text-[15px]">{t.yourScore}</strong>
              <span className="text-[13px] text-soft">{pointsText(mine.items, lang)}</span>
            </div>
            <strong className="flex-none font-serif text-[40px] leading-none text-gold tabular-nums">{signed(mine.score)}</strong>
          </div>}
        </section>}
        {review ? (
          <div className="flex items-center justify-center gap-3">
            <Link to={`/g/${review}`} className="glass flex min-h-11 min-w-[45%] items-center justify-center rounded-full border-gold! px-6 text-[15px] font-bold text-gold">{reviewTexts[lang].open}</Link>
            <ShareButton label={reviewTexts[lang].share} text={reviewTexts[lang].shareText(findBoard(room.board)!.name[lang], title)} url={reviewLink(review)} onManual={() => setManual(true)} className="glass rounded-full border-gold! text-gold" />
          </div>
        ) : <p className="over-rose flex min-h-11 items-center justify-center text-sm">{reviewTexts[lang].saving}</p>}
        {review && fill && <Link to={`/g/${review}/fill`} className="btn btn-gold mx-auto flex min-w-[60%] items-center justify-center">{manualTexts[lang].fill}</Link>}
        {review && manual && <p className="over-rose text-center text-sm wrap-anywhere select-all">{reviewLink(review)}</p>}
        <div className="flex-1" />
        {room.me.kind === 'host' ? (
          <BottomBar live={live} waiting={waiting} error={error} clear>
            <button type="button" disabled={!live || waiting.length > 0} onClick={() => send({ type: 'endGame' })} className="btn btn-gold mx-auto min-w-[60%]"><Label sending={isWaiting(waiting, 'endGame')}>{t.again}</Label></button>
          </BottomBar>
        ) : (
          <div className="over-rose pb-4 text-center text-[15px]">
            <StatusLine live={live} waiting={waiting} error={error} />
            <p>{t.waitAgain}</p>
          </div>
        )}
      </main>
    </PhoneFrame>
  );
}

export const withFaces = (players: OverStage['players'], seats: SeatView[]) => players.map((p) => ({ ...p, avatar: seats[p.seat - 1]!.avatar }));

/** Everyone's own picture and their role. The game is over, so nothing is secret any more. */
export function RoleGrid({ players, board, big = false, mine }: { players: { seat: number; roles: string[]; avatar: string }[]; board: string; big?: boolean; mine?: number }) {
  const { lang, t } = useLang();
  return (
    <ul className={`grid gap-x-1 gap-y-3 p-4 text-center glass ${big ? 'grid-cols-6 text-lg' : `grid-cols-4 ${lang === 'zh' ? 'text-[13px]' : 'text-[11px]'}`}`}>
      {players.map((p) => {
        const wolf = isWolf(p.roles);
        return (
          <li key={p.seat} className="min-w-0">
            <Avatar seed={p.avatar} className={`mx-auto block ring-[2.5px] ${wolf ? 'ring-[#ff5c7a]' : 'ring-[#8f86b3]'} ${big ? 'size-20' : 'size-13'}`} />
            <strong className={p.seat === mine ? 'text-[#4fd08f]' : ''}>{t.seatNo(p.seat)}</strong> <span className={`break-keep ${wolf ? 'text-wolf' : ''}`}>{roleNames(p.roles, lang, board)}</span>
          </li>
        );
      })}
    </ul>
  );
}
