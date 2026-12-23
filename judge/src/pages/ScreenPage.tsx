import { useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { findBoard } from '../../shared/boards.ts';
import type { GameView, RoomView, Ticket } from '../../shared/protocol.ts';
import { steps } from '../../shared/steps.ts';
import { dropTicket, loadTicket } from '../api.ts';
import { Fireflies } from '../Fireflies.tsx';
import { useLang } from '../i18n.tsx';
import { Lightning } from '../Lightning.tsx';
import { JoinQr, Rose, LangButton, Notice, SeatColumns, useNamedSeats } from '../ui.tsx';
import { useRoom } from '../useRoom.ts';
import { useSeconds } from '../useSeconds.ts';
import { useWakeLock } from '../useWakeLock.ts';
import { lineFor, RestoreVoice, useVoice, VoiceSheet } from '../voice.tsx';

export function ScreenPage() {
  const code = useParams().code!;
  const ticket = loadTicket('screen');
  return ticket?.code === code ? <Screen ticket={ticket} /> : <Navigate to="/" replace />;
}

function Screen({ ticket }: { ticket: Ticket }) {
  const { lang, t } = useLang();
  const { room, status, clockGap, send } = useRoom(ticket);
  const live = status === 'live';
  const voice = useVoice(ticket.code, room?.game, live, send);
  const [open, setOpen] = useState(false);
  useWakeLock(true);

  if (status === 'closed' || status === 'signedOut') {
    return (
      <Notice text={t.closed}>
        <Link to="/" onClick={() => dropTicket('screen', ticket.code)} className="btn btn-gold">{t.home}</Link>
      </Notice>
    );
  }
  if (!room) return <Notice text={t.connecting} />;

  const stage = room.game?.stage;
  const night = stage?.kind === 'night';
  const silent = !!room.game && !room.voice && !room.test;
  const fall = stage?.kind === 'night' && stage.part === 'fall';
  return (
    <div className={`isolate flex min-h-dvh flex-col px-7 ${night ? 'bg-[#0b0a18] text-[#cdc6df]' : 'glow'}`}>
      {!room.game ? <Lightning /> : fall && <Lightning once />}
      <Rose big dim={night} />
      <Fireflies behind dim={night} />
      <header className="flex items-center justify-between gap-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-6">
          <strong className="font-serif text-xl font-black">{t.brand}</strong>
          <span>{findBoard(room.board)!.name[lang]}</span>
          {room.test && <strong className="text-gold">{t.testMode}</strong>}
          {room.game && <span className="tabular-nums">{t.room} {room.code}</span>}
        </div>
        <LangButton />
      </header>
      <main className="my-auto py-4">
        <Table room={room} night={night}>
          {room.game ? <Judge room={room} game={room.game} clockGap={clockGap} /> : <Invite room={room} />}
        </Table>
        {silent && !voice.lost && <button type="button" onClick={voice.turnOn} className="btn btn-gold mx-auto mt-8 block px-10 text-2xl">{t.voiceRestore}</button>}
      </main>
      <footer className="flex items-center justify-between gap-4 py-3">
        <span role="status">{live ? t.screenPublic : t.reconnecting}</span>
        <button type="button" onClick={() => setOpen(true)} className="btn-line min-h-11 rounded-lg px-4 font-bold">
          {voice.on ? t.voiceOn : t.voiceOff}
        </button>
      </footer>
      {voice.lost && <RestoreVoice voice={voice} />}
      {open && <VoiceSheet voice={voice} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Table({ room, night, children }: { room: RoomView; night: boolean; children: ReactNode }) {
  return <SeatColumns seats={useNamedSeats(room.seats, null, night)} big>{children}</SeatColumns>;
}

function Invite({ room }: { room: RoomView }) {
  const { t } = useLang();
  const empty = room.seats.filter((s) => s.name === null).map((s) => s.seat);
  return (
    <>
      <span className="text-xl">
        {t.seated} {room.seats.length - empty.length} / {room.seats.length}
      </span>
      <h1 className="text-4xl lg:text-6xl">{empty.length ? t.missing(empty) : t.full}</h1>
      <div className="flex flex-wrap items-center justify-center gap-6 rounded-2xl bg-panel p-5 text-ink">
        <div className="w-52"><JoinQr code={room.code} password={room.password} /></div>
        <dl className="grid grid-cols-[auto_auto] items-baseline gap-x-4 text-left">
          <dt className="text-muted">{t.room}</dt>
          <dd className="text-5xl font-bold tabular-nums">{room.code}</dd>
          <dt className="text-muted">{t.password}</dt>
          <dd className="text-5xl font-bold tabular-nums">{room.password}</dd>
        </dl>
      </div>
      <p className="max-w-xl">{t.screenHelp}</p>
    </>
  );
}

/** The judge: what is happening, the countdown, and the words being spoken. */
function Judge({ room, game, clockGap }: { room: RoomView; game: GameView; clockGap: number }) {
  const { lang, t } = useLang();
  const { stage } = game;
  const step = stage.kind === 'night' && stage.part === 'act' ? stage.step : null;
  const left = useSeconds(step ? game.endsAt : null, clockGap, step ? room.seconds[step]! : 0);
  const waiting = stage.kind === 'night' && game.endsAt === null;
  const away = stage.kind === 'cards' ? room.seats.filter((s) => !s.online).map((s) => s.seat) : [];
  const line = waiting ? t.voiceGoneScreen : lineFor(stage, t, lang);
  const title = waiting ? t.voiceGone : stage.kind === 'cards' ? t.screenCards : stage.kind === 'dawn' ? t.dawn : step ? steps[step]!.name[lang] : t.closeEyes;
  return (
    <>
      <span className="text-xl">{stage.kind === 'cards' ? t.readyCount(game.ready, room.seats.length) : t.night(stage.night)}</span>
      <h1 className="text-4xl lg:text-6xl">{title}</h1>
      {stage.kind === 'night' && <strong className="h-44 text-[11rem] leading-none text-[#b9aedb] tabular-nums">{step ? left : ''}</strong>}
      <p className="max-w-2xl rounded-xl border-[1.5px] border-[#4a3f70] bg-[#1a1433] px-6 py-3 text-xl">{line}</p>
      {away.length > 0 && <strong className="text-xl">{t.awayNow(away)}</strong>}
      <span className="text-sm">{stage.kind === 'cards' ? t.screenCardsText : stage.kind === 'dawn' ? t.dawnText : waiting ? '' : t.noPause}</span>
    </>
  );
}
