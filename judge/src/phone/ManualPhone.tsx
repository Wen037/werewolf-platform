import { useState } from 'react';
import { sidesOf } from '../../shared/fill.ts';
import type { GameView } from '../../shared/protocol.ts';
import { GuideButton } from '../BoardGuide.tsx';
import { dayTexts } from '../day-text.ts';
import { useLang } from '../i18n.tsx';
import { manualTexts } from '../manual-text.ts';
import { Confirm, PhoneFrame, Sheet } from '../ui.tsx';
import { BottomBar } from './BottomBar.tsx';
import { HoldCard } from './CardsPhone.tsx';
import type { PhoneProps } from './types.ts';

/** The host leads the game at the table. Everyone can look at their own role, and nobody, also not the host, learns anything new. */
export function ManualPhone({ room, live, waiting, error, send, game, day }: PhoneProps & { game: GameView; day: number }) {
  const { lang, t: common } = useLang();
  const t = manualTexts[lang];
  const [ask, setAsk] = useState<'finish' | 'resume' | null>(null);
  const isHost = room.me.kind === 'host';
  const busy = waiting.length > 0;
  const { me } = game;
  const out = game.seats.filter((s) => s.out || s.absent).map((s) => s.seat);
  return (
    <PhoneFrame rose title={`${common.room} ${room.code}`} sub={room.me.seat === null ? dayTexts[lang].day(day) : `${common.seatNo(room.me.seat)} · ${dayTexts[lang].day(day)}`}>
      <main className="flex flex-1 flex-col gap-3 px-5">
        <div className="over-rose">
          <h1 className="text-[26px]">{t.title}</h1>
          <p>{t.sub}</p>
          <p className="text-sm text-soft">{t.outNow(out)}</p>
        </div>
        {me && room.me.seat !== null ? <HoldCard me={me} seat={room.me.seat} board={room.board} hint={false} playing={out.includes(room.me.seat) ? 'out' : 'in'} /> : <div className="flex-1" />}
        <div className="flex justify-center gap-6 text-sm font-bold">
          <GuideButton board={room.board} picked={room} className="underline" />
          {isHost && <button type="button" disabled={!live || busy} className="min-h-11 underline" onClick={() => setAsk('resume')}>{t.resume}</button>}
        </div>
        <BottomBar live={live} waiting={waiting} error={error} note={isHost ? undefined : t.waitHost}>
          {isHost && <button type="button" disabled={!live || busy} className="btn btn-gold" onClick={() => setAsk('finish')}>{t.finish}</button>}
        </BottomBar>
      </main>
      {ask === 'resume' && <Confirm title={t.resumeAsk} text={t.resumeText} yes={t.resumeYes} busy={busy} onNo={() => setAsk(null)} onYes={() => send({ type: 'resume' })} />}
      {ask === 'finish' && <Finish board={room.board} busy={busy} onNo={() => setAsk(null)} onYes={(winner) => send({ type: 'reveal', winner })} />}
    </PhoneFrame>
  );
}

/** Every role becomes public, so the host has to name a winner first. */
function Finish({ board, busy, onNo, onYes }: { board: string; busy: boolean; onNo: () => void; onYes: (winner: string) => void }) {
  const { lang, t: common } = useLang();
  const t = manualTexts[lang];
  const [winner, setWinner] = useState<string | null>(null);
  return (
    <Sheet onClose={onNo}>
      <h2 className="text-xl">{t.finishAsk}</h2>
      <div role="group" aria-label={t.finishAsk} className="flex gap-3">
        {sidesOf(board).map((side) => (
          <button key={side} type="button" aria-pressed={winner === side} onClick={() => setWinner(side)} className={`btn flex-1 ${winner === side ? 'btn-gold' : 'btn-line'}`}>{t.sides[side]}</button>
        ))}
      </div>
      <p>{t.finishText}</p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn btn-line" onClick={onNo}>{common.cancel}</button>
        <button type="button" disabled={winner === null || busy} className="btn btn-red" onClick={() => onYes(winner!)}>{busy ? common.sending : t.finishYes}</button>
      </div>
    </Sheet>
  );
}

/** What the host sees after "take over", before it happens. */
export function TakeOver({ busy, onNo, send }: { busy: boolean; onNo: () => void; send: PhoneProps['send'] }) {
  const { lang } = useLang();
  const t = manualTexts[lang];
  return <Confirm title={t.takeOver} text={t.takeOverText.join(lang === 'zh' ? '' : ' ')} yes={t.takeOverYes} busy={busy} onNo={onNo} onYes={() => send({ type: 'takeOver' })} />;
}
