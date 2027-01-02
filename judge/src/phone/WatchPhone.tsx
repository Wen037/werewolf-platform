import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { findBoard, wordsOn } from '../../shared/boards.ts';
import { mayTakeOver } from '../../shared/fill.ts';
import { DAWN_COUNTDOWN, nightSeconds, stageSeconds, stepName } from '../../shared/steps.ts';
import type { GameView } from '../../shared/protocol.ts';
import { dropTicket } from '../api.ts';
import { GuideButton } from '../BoardGuide.tsx';
import { daySeats, goneTag } from '../day-seats.ts';
import { dayTexts } from '../day-text.ts';
import { faceOf } from '../Face.tsx';
import { useHints } from '../hints.ts';
import { useLang } from '../i18n.tsx';
import { manualTexts } from '../manual-text.ts';
import { shownRole } from '../known.ts';
import { Clock, Confirm, DAY_AROUND, PhoneFrame, robotSeat, SeatColumns, seatSize, type SeatLook } from '../ui.tsx';
import { useSeconds } from '../useSeconds.ts';
import { AwayNow, EndGame, NightNow } from './CardsPhone.tsx';
import { HomeLink } from './LobbyPhone.tsx';
import { ManualPhone, TakeOver } from './ManualPhone.tsx';
import { NewPhone } from './NewPhone.tsx';
import { OverPhone } from './OverPhone.tsx';
import { PublicRecord } from './PublicRecord.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

/**
 * For someone without a seat in this game. The server sends them only what the whole table may know.
 * A host who watches still leads the game, with the same buttons as a host who plays.
 */
export function WatchPhone({ game, clockGap, ...phone }: PhoneProps & { game: GameView; clockGap: number }) {
  const { room, live, waiting, error, send } = phone;
  const { lang, t } = useLang();
  const navigate = useNavigate();
  const hints = useHints().on;
  const [claiming, setClaiming] = useState(false);
  const [ask, setAsk] = useState<'end' | 'night' | 'next' | 'back' | 'takeOver' | null>(null);
  const isHost = room.me.kind === 'host';
  const busy = waiting.length > 0;
  const { stage } = game;
  const night = stage.kind === 'night';
  const step = night && (stage.part === 'act' || stage.part === 'wake') ? stage.step : null;
  const dawn = night && stage.part === 'dawn';
  const most = night ? nightSeconds(stage, room.seconds) : stage.kind in room.seconds ? stageSeconds(stage, room.seconds) : 0;
  const left = useSeconds(most ? game.endsAt : null, clockGap, most);

  if (claiming || room.me.claim !== null) return <NewPhone {...phone} onBack={() => setClaiming(false)} />;
  if (stage.kind === 'over') return <OverPhone {...phone} stage={stage} review={game.review} fill={game.fill} />;

  if (stage.kind === 'manual') return <ManualPhone {...phone} game={game} day={stage.day} />;

  const day = dayTexts[lang];
  const stopped = night && game.endsAt === null;
  const title = stage.kind === 'cards' ? (stage.guess ? t.screenNext : t.screenCards) : !night ? day.heading(stage).title : stopped ? t.voiceGone : step ? wordsOn(stepName(step)[lang], room.board) : dawn ? t.compose : t.closeEyes;
  const faces = room.seats.map((s, i) => ({ seat: s.seat, face: faceOf(s, game.seats[i]!) }));
  const seats: SeatLook[] = stage.kind === 'cards'
    ? faces.map((s) => ({ ...s, tone: 'normal', tag: '' }))
    : night
      ? faces.map((s, i) => {
        const gone = goneTag(game.seats[i]!, lang);
        return { ...s, tone: gone ? 'nightOut' : 'night', tag: gone ?? '', known: shownRole(game.seats[i]!, lang, room.board) };
      })
      : daySeats(game, stage, lang, room.board).map((look, i) => ({ ...look, ...faces[i]! }));
  const leave = () => {
    send({ type: 'leave' });
    dropTicket('phone', room.code);
    navigate('/');
  };
  return (
    <PhoneFrame night={night} rose title={stage.kind === 'cards' ? `${t.room} ${room.code}` : night ? t.night(stage.night) : day.day(stage.day)} sub={t.watching}
      action={isHost ? <HomeLink /> : <button type="button" disabled={!live} onClick={leave} className="min-h-11 px-2 font-bold text-gold">{t.leave}</button>}>
      <main className="over-rose flex flex-1 flex-col gap-2 px-5" style={seatSize(room.seats.length, DAY_AROUND)}>
        <div className="flex min-h-11 flex-none items-center justify-between gap-3">
          <h1 className="min-w-0 text-[26px] max-[379px]:text-[22px]">{title}</h1>
          {isHost && (game.back || game.next) && (
            <div className="flex flex-none gap-2">
              {game.back && <button type="button" disabled={!live || busy} onClick={() => setAsk('back')} className="btn-line min-h-11 rounded-xl px-2.5 text-sm font-bold whitespace-nowrap">{day.back}</button>}
              {game.next && <button type="button" disabled={!live || busy} data-glow onClick={() => setAsk('next')} className="btn-gold min-h-11 flex-none rounded-xl px-4 text-[15px] font-bold whitespace-nowrap">{day.nextStage}</button>}
            </div>
          )}
        </div>
        <StatusLine live={live} waiting={waiting} error={error} note={hints && isHost && game.next ? day.tips.talk : undefined} />
        <SeatColumns seats={seats} robot={robotSeat(room.seats)}>
          {stage.kind !== 'cards' && !night && <PublicRecord game={game} dayFirst={!!findBoard(room.board)!.guess} day={stage.day} me={0} fresh={stage.kind === 'news' ? stage.events.length : 0} />}
          {most > 0 && (!dawn || left <= DAWN_COUNTDOWN) && <Clock left={left} most={most} night={night} />}
          {stage.kind === 'cards' && <span className="text-xl">{t.readyCount(game.ready, room.seats.length)}</span>}
        </SeatColumns>
        <div className="flex-1" />
        <p className="text-center text-sm">{t.watchNote}</p>
        {isHost && stage.kind === 'cards' && <AwayNow seats={room.seats} />}
        {/* At night there is nothing for the host to press. */}
        <div className={`mb-3 flex text-sm font-bold ${isHost && stage.kind === 'cards' ? 'justify-between gap-2' : 'justify-center gap-6'}`}>
          {isHost && !night && <button type="button" className="min-h-11 underline" onClick={() => setAsk('end')}>{t.endGame}</button>}
          {isHost && mayTakeOver(stage, game.record, !!findBoard(room.board)!.guess && 'day' in stage && stage.day === 1) && <button type="button" className="min-h-11 underline" onClick={() => setAsk('takeOver')}>{manualTexts[lang].takeOver}</button>}
          <GuideButton board={room.board} picked={room} className="underline" />
          {isHost && stage.kind === 'cards' && <button type="button" className="min-h-11 underline" onClick={() => setAsk('night')}>{stage.guess ? t.talkNow : t.nightNow}</button>}
          {!isHost && <button type="button" className="min-h-11 underline" onClick={() => setClaiming(true)}>{t.newPhone}</button>}
        </div>
      </main>
      {ask === 'end' && !night && <EndGame busy={busy} onNo={() => setAsk(null)} send={send} />}
      {ask === 'takeOver' && <TakeOver busy={busy} onNo={() => setAsk(null)} send={send} />}
      {ask === 'night' && stage.kind === 'cards' && <NightNow guess={!!stage.guess} missing={room.seats.length - game.ready} busy={busy} onNo={() => setAsk(null)} send={send} />}
      {ask === 'back' && game.back && <Confirm title={day.backAsk(game.back)} text={day.backText} yes={day.back} busy={busy} onNo={() => setAsk(null)} onYes={() => send({ type: 'goBack' })} />}
      {ask === 'next' && game.next && <Confirm title={day.nextAsk} text={day.nextIs(game.next)} busy={busy} onNo={() => setAsk(null)} onYes={() => send({ type: 'next' })} />}
    </PhoneFrame>
  );
}
