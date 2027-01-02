import { useState, type ReactNode } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { findBoard, wordsOn } from '../../shared/boards.ts';
import type { GameView, RoomView, Ticket } from '../../shared/protocol.ts';
import { COUNTDOWN, DAWN_COUNTDOWN, stageSeconds, stepName, nightSeconds } from '../../shared/steps.ts';
import { dropTicket, loadTicket } from '../api.ts';
import { daySeats, goneTag } from '../day-seats.ts';
import { shownRole } from '../known.ts';
import { manualTexts } from '../manual-text.ts';
import { dayTexts } from '../day-text.ts';
import { Fireflies } from '../Fireflies.tsx';
import { useLang } from '../i18n.tsx';
import { Lightning } from '../Lightning.tsx';
import { RoleGrid, withFaces } from '../phone/OverPhone.tsx';
import { faceOf } from '../Face.tsx';
import { Brand, JoinQr, LangButton, Loading, Notice, Rose, robotSeat, SeatColumns, useNamedSeats, type SeatLook } from '../ui.tsx';
import { useRoom } from '../useRoom.ts';
import { useSeconds } from '../useSeconds.ts';
import { useWakeLock } from '../useWakeLock.ts';
import { noteOf, VoteList } from '../VoteList.tsx';
import { useSoundNote } from '../SoundNote.tsx';
import { lineFor, RestoreVoice, useVoice, VoiceIsOn, VoiceSheet } from '../voice.tsx';

export function ScreenPage() {
  const code = useParams().code!;
  const ticket = loadTicket('screen');
  return ticket?.code === code ? <Screen ticket={ticket} /> : <Navigate to="/" replace />;
}

function Screen({ ticket }: { ticket: Ticket }) {
  const { lang, t } = useLang();
  const { room, status, clockGap, muted, send } = useRoom(ticket);
  const live = status === 'live';
  const voice = useVoice(ticket.code, room?.board ?? '', room?.game, live, clockGap, muted, send);
  const [open, setOpen] = useState(false);
  const sound = useSoundNote(voice, { elsewhere: !!room?.voice, exposed: false, big: true });
  useWakeLock(true);

  if (status === 'closed' || status === 'signedOut') {
    return (
      <Notice text={t.closed}>
        <Link to="/" onClick={() => dropTicket('screen', ticket.code)} className="btn btn-gold flex items-center">{t.home}</Link>
      </Notice>
    );
  }
  if (!room) return <Loading />;

  const stage = room.game?.stage;
  const night = stage?.kind === 'night';
  const silent = !!room.game && stage?.kind !== 'manual' && !room.voice && !room.test;
  // Lightning only at moments everybody knows about.
  const flash = (stage?.kind === 'night' && stage.part === 'fall') || stage?.kind === 'over' || (stage?.kind === 'news' && stage.events.some((e) => e.type === 'exiled'));
  return (
    <div className={`isolate flex min-h-dvh flex-col px-7 ${night ? 'bg-[#0b0a18] text-[#cdc6df]' : 'glow'}`}>
      {!room.game ? <Lightning /> : flash && <Lightning once />}
      <Rose big dim={night} />
      <Fireflies behind dim={night} />
      <header className="flex items-center justify-between gap-4 py-3">
        <div className="flex flex-wrap items-center gap-x-6">
          <Brand />
          <span>{findBoard(room.board)!.name[lang]}</span>
          {room.test && <strong className="text-gold">{t.testMode}</strong>}
          {room.game && <span className="tabular-nums">{t.room} {room.code}</span>}
        </div>
        <LangButton />
      </header>
      <main className="my-auto py-4">
        <Table room={room} night={night}>
          {room.game ? <Judge room={room} game={room.game} clockGap={clockGap} note={room.game.stage.kind !== 'over' && room.game.stage.kind !== 'manual' && sound.note} /> : <Invite room={room} />}
        </Table>
        {silent && !voice.lost && <button type="button" onClick={voice.turnOn} className="btn btn-gold mx-auto mt-8 block px-10 text-2xl">{t.voiceRestore}</button>}
      </main>
      <footer className="flex items-center justify-between gap-4 py-3">
        <span role="status">{live ? t.screenPublic : t.reconnecting}</span>
        <button type="button" onClick={() => setOpen(true)} className="btn-line min-h-11 rounded-lg px-4 font-bold">
          {voice.on ? <VoiceIsOn /> : t.voiceOff}
        </button>
      </footer>
      {sound.question}
      {voice.lost && !room.voice && stage?.kind !== 'manual' && <RestoreVoice voice={voice} />}
      {open && <VoiceSheet voice={voice} onClose={() => setOpen(false)} />}
    </div>
  );
}

function Table({ room, night, children }: { room: RoomView; night: boolean; children: ReactNode }) {
  const { lang } = useLang();
  const named = useNamedSeats(room.seats, null, night);
  const stage = room.game?.stage;
  const day = room.game && stage && stage.kind !== 'cards' && stage.kind !== 'night' && stage.kind !== 'manual' ? daySeats(room.game, stage, lang, room.board) : null;
  const seats = named.map((plain, i): SeatLook => {
    if (!room.game || stage?.kind === 'cards') return plain;
    const face = faceOf(room.seats[i]!, room.game.seats[i]!);
    if (day) return { ...day[i]!, tag: day[i]!.tag || plain.tag, face };
    const gone = goneTag(room.game.seats[i]!, lang);
    const known = shownRole(room.game.seats[i]!, lang, room.board);
    return gone ? { ...plain, face, known, tone: 'nightOut', tag: gone } : { ...plain, face, known };
  });
  return <SeatColumns seats={seats} robot={robotSeat(room.seats)} big>{children}</SeatColumns>;
}

function Invite({ room }: { room: RoomView }) {
  const { t } = useLang();
  const empty = room.seats.filter((s) => s.name === null).map((s) => s.seat);
  return (
    <>
      <span className="text-xl">
        {t.seated} {t.seatedCount(room.seats.length - empty.length, room.seats.length)}
      </span>
      <h1 className="text-4xl lg:text-6xl">{empty.length ? t.missing(empty) : t.full}</h1>
      <div className="flex flex-wrap items-center justify-center gap-6 frost p-5">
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
function Judge({ room, game, clockGap, note }: { room: RoomView; game: GameView; clockGap: number; note: ReactNode }) {
  const { lang, t } = useLang();
  const { stage } = game;
  const step = stage.kind === 'night' ? (stage.part === 'act' || stage.part === 'wake' ? stage.step : null) : stage.kind in room.seconds ? stage.kind : null;
  const dawn = stage.kind === 'night' && stage.part === 'dawn';
  const left = useSeconds(step || dawn ? game.endsAt : null, clockGap, stage.kind === 'night' ? nightSeconds(stage, room.seconds) : step ? stageSeconds(stage, room.seconds) : 0);
  const day = dayTexts[lang];
  const waiting = stage.kind === 'night' && game.endsAt === null;
  const away = stage.kind === 'cards' ? room.seats.filter((s) => !s.online).map((s) => s.seat) : [];
  // The judge says less than what is written here. Who voted for whom is listed below.
  const line = waiting ? t.voiceGoneScreen : stage.kind === 'news' ? stage.events.map(day.newsShown).join(lang === 'zh' ? '' : ' ') : lineFor(stage, t, lang, room.board);
  const words = stage.kind === 'cards'
    ? { top: t.readyCount(game.ready, room.seats.length), title: stage.guess ? t.screenNext : t.screenCards, foot: t.screenCardsText }
    : stage.kind === 'night'
      ? { top: t.night(stage.night), title: waiting ? t.voiceGone : step ? wordsOn(stepName(step)[lang], room.board) : dawn ? t.compose : t.closeEyes, foot: waiting ? '' : t.noPause }
      : stage.kind === 'manual'
        ? { top: day.day(stage.day), title: manualTexts[lang].title, foot: manualTexts[lang].sub }
      : { top: day.day(stage.day), title: day.heading(stage).title, foot: day.heading(stage).sub };
  return (
    <>
      <span className="flex items-center gap-1 text-xl">{words.top}{note}</span>
      <h1 className="text-4xl lg:text-6xl">{words.title}</h1>
      {(stage.kind === 'night' || step) && <strong className={`h-44 text-[11rem] leading-none tabular-nums ${stage.kind === 'night' && left > 0 && left <= COUNTDOWN ? 'text-[#f0a9bc]' : 'text-[#b9aedb]'}`}>{step || (dawn && left <= DAWN_COUNTDOWN) ? left : ''}</strong>}
      {stage.kind === 'news' && stage.events.map((e, i) => 'votes' in e && <div key={i} className="w-full max-w-xl"><VoteList big note={noteOf(game, stage.day, e)} /></div>)}
      {stage.kind === 'over' ? <RoleGrid players={withFaces(stage.players, room.seats)} board={room.board} big /> : line && (
        <p className="max-w-2xl rounded-xl border-[1.5px] border-[#4a3f70] bg-[#1a1433] px-6 py-3 text-xl">{line}</p>
      )}
      {away.length > 0 && <strong className="text-xl">{t.awayNow(away)}</strong>}
      <span className="text-sm">{words.foot}</span>
    </>
  );
}
