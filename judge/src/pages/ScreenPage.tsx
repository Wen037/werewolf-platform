import { Link, Navigate, useParams } from 'react-router-dom';
import { findBoard } from '../../shared/boards.ts';
import type { Ticket } from '../../shared/protocol.ts';
import { dropTicket, loadTicket } from '../api.ts';
import { useLang } from '../i18n.tsx';
import { JoinQr, LangButton, Notice, SeatColumns } from '../ui.tsx';
import { useRoom } from '../useRoom.ts';

export function ScreenPage() {
  const code = useParams().code!;
  const ticket = loadTicket('screen');
  return ticket?.code === code ? <Screen ticket={ticket} /> : <Navigate to="/" replace />;
}

function Screen({ ticket }: { ticket: Ticket }) {
  const { lang, t } = useLang();
  const { room, status } = useRoom(ticket);

  if (status === 'closed' || status === 'signedOut') {
    return (
      <Notice text={t.closed}>
        <Link to="/" onClick={() => dropTicket('screen', ticket.code)} className="btn btn-gold">{t.home}</Link>
      </Notice>
    );
  }
  if (!room) return <Notice text={t.connecting} />;

  const empty = room.seats.filter((s) => s.name === null).map((s) => s.seat);
  return (
    <div className="glow flex min-h-dvh flex-col px-7">
      <header className="flex items-center justify-between gap-4 py-3">
        <div className="flex flex-wrap items-baseline gap-x-6">
          <strong className="font-serif text-xl font-black">{t.brand}</strong>
          <span>{findBoard(room.board)!.name[lang]}</span>
        </div>
        <LangButton />
      </header>
      <main className="my-auto py-4">
        <SeatColumns seats={room.seats} mine={null} big>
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
        </SeatColumns>
      </main>
      <footer className="py-3 text-soft" role="status">{status === 'live' ? t.screenPublic : t.reconnecting}</footer>
    </div>
  );
}
