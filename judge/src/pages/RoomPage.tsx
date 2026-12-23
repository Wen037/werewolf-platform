import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { findBoard } from '../../shared/boards.ts';
import type { SeatView, Ticket } from '../../shared/protocol.ts';
import { dropTicket, joinRoom, loadTicket, savedName, saveName, saveTicket, type Failure } from '../api.ts';
import { BoardList } from '../BoardList.tsx';
import { useLang } from '../i18n.tsx';
import { NameField } from '../NameField.tsx';
import { ErrorText, JoinQr, Notice, PhoneFrame, SeatColumns, Sheet } from '../ui.tsx';
import { useRoom } from '../useRoom.ts';

export function RoomPage() {
  const code = useParams().code!;
  const [ticket, setTicket] = useState(() => {
    const saved = loadTicket('phone');
    return saved?.code === code ? saved : null;
  });
  if (!ticket) return <JoinForm code={code} onJoined={setTicket} />;
  return <Lobby key={ticket.token} ticket={ticket} onSignedOut={() => setTicket(null)} />;
}

function JoinForm({ code, onJoined }: { code: string; onJoined: (ticket: Ticket) => void }) {
  const { t } = useLang();
  const { hash } = useLocation();
  const [password, setPassword] = useState(/^#\d{3}$/.test(hash) ? hash.slice(1) : '');
  const [name, setName] = useState(savedName);
  const [error, setError] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const result = await joinRoom(code, password, name);
    setBusy(false);
    if ('error' in result) return setError(result.error);
    saveName(name);
    saveTicket('phone', result.ticket);
    onJoined(result.ticket);
  };

  return (
    <PhoneFrame title={`${t.room} ${code}`} action={<HomeLink />}>
      <form onSubmit={join} className="m-5 flex flex-col gap-4 rounded-2xl bg-panel p-5 text-ink">
        <h1 className="text-2xl">{t.join}</h1>
        <NameField value={name} onChange={setName} />
        <label className="block text-sm font-bold">
          {t.password}
          <input
            className="field mt-1 font-normal tabular-nums"
            inputMode="numeric"
            autoComplete="off"
            placeholder={t.passwordHint}
            value={password}
            onChange={(e) => setPassword(e.target.value.replace(/\D/g, '').slice(0, 3))}
          />
        </label>
        <button disabled={busy || !name.trim() || password.length !== 3} className="btn btn-gold">
          {t.join}
        </button>
        <ErrorText error={error} />
      </form>
    </PhoneFrame>
  );
}

type Open = { kind: 'qr' | 'board' | 'close' } | { kind: 'clear'; seat: SeatView } | null;

function Lobby({ ticket, onSignedOut }: { ticket: Ticket; onSignedOut: () => void }) {
  const { lang, t } = useLang();
  const navigate = useNavigate();
  const { room, status, error, send } = useRoom(ticket);
  const [open, setOpen] = useState<Open>(null);
  const shut = () => setOpen(null);

  if (status === 'closed') {
    return (
      <Notice text={t.closed}>
        <Link to="/" onClick={() => dropTicket('phone', ticket.code)} className="btn btn-gold">
          {t.home}
        </Link>
      </Notice>
    );
  }
  if (status === 'signedOut') {
    return (
      <Notice text={t.errors.signedOut}>
        <button type="button" className="btn btn-gold" onClick={() => { dropTicket('phone', ticket.code); onSignedOut(); }}>
          {t.join}
        </button>
      </Notice>
    );
  }
  if (!room) return <Notice text={t.connecting} />;

  const { me, seats } = room;
  const isHost = me.kind === 'host';
  const empty = seats.filter((s) => s.name === null).map((s) => s.seat);
  const live = status === 'live';

  const pick = (s: SeatView) => {
    if (!live || s.seat === me.seat) return;
    if (s.name === null) send({ type: 'sit', seat: s.seat });
    else if (isHost) setOpen({ kind: 'clear', seat: s });
  };
  const leave = () => {
    send({ type: 'leave' });
    dropTicket('phone', room.code);
    navigate('/');
  };

  return (
    <PhoneFrame
      title={`${t.room} ${room.code}`}
      sub={`${t.password} ${room.password} · ${findBoard(room.board)!.name[lang]}`}
      action={
        isHost ? <HomeLink /> : (
          <button type="button" onClick={leave} disabled={!live} className="min-h-11 px-2 font-bold text-gold">
            {t.leave}
          </button>
        )
      }
    >
      <main className="flex flex-1 flex-col gap-4 px-5 pb-5">
        <div>
          <h1 className="text-[26px]">{isHost ? t.invite : t.findSeat}</h1>
          <p className="mt-1 text-sm text-soft">{isHost ? t.inviteSub : t.findSeatSub}</p>
        </div>
        <SeatColumns seats={seats} mine={me.seat} onPick={pick}>
          <span className="text-sm">{t.seated}</span>
          <strong className="text-3xl tabular-nums">
            {seats.length - empty.length} / {seats.length}
          </strong>
          <span className="text-sm">{empty.length ? t.missing(empty) : t.full}</span>
          {isHost && (
            <>
              <button type="button" className="btn w-full bg-panel text-ink" onClick={() => setOpen({ kind: 'qr' })}>
                {t.qr}
              </button>
              <button type="button" className="btn w-full bg-panel text-ink" onClick={() => setOpen({ kind: 'board' })}>
                {t.changeBoard}
              </button>
            </>
          )}
          {me.seat !== null && (
            <button type="button" className="min-h-11 px-3 text-sm font-bold underline" onClick={() => send({ type: 'stand' })}>
              {t.stand}
            </button>
          )}
        </SeatColumns>
        <div className="mt-auto flex flex-col gap-2">
          {live ? <ErrorText error={error} /> : <p role="status" className="min-h-6 text-center text-[15px]">{t.reconnecting}</p>}
          <button type="button" disabled className="btn btn-gold">
            {empty.length ? t.waitSeats : isHost ? t.startSoon : t.waitHost}
          </button>
          {isHost && (
            <button type="button" className="min-h-11 text-sm font-bold underline" onClick={() => setOpen({ kind: 'close' })}>
              {t.closeRoom}
            </button>
          )}
        </div>
      </main>

      {open?.kind === 'qr' && (
        <Sheet onClose={shut}>
          <JoinQr code={room.code} password={room.password} />
          <p className="text-center text-xl font-bold tabular-nums">
            {t.room} {room.code} · {t.password} {room.password}
          </p>
          <button type="button" className="btn btn-gold" onClick={shut}>{t.close}</button>
        </Sheet>
      )}
      {open?.kind === 'board' && (
        <Sheet onClose={shut}>
          <BoardList value={room.board} onPick={(board) => { send({ type: 'setBoard', board }); shut(); }} />
        </Sheet>
      )}
      {open?.kind === 'close' && (
        <Confirm title={t.closeRoom} text={t.closeRoomAsk} onNo={shut} onYes={() => { send({ type: 'close' }); shut(); }} />
      )}
      {open?.kind === 'clear' && (
        <Confirm
          title={t.clearSeatAsk(open.seat.seat, open.seat.name!)}
          onNo={shut}
          onYes={() => { send({ type: 'clearSeat', seat: open.seat.seat }); shut(); }}
        />
      )}
    </PhoneFrame>
  );
}

function Confirm({ title, text, onYes, onNo }: { title: string; text?: string; onYes: () => void; onNo: () => void }) {
  const { t } = useLang();
  return (
    <Sheet onClose={onNo}>
      <h2 className="text-xl">{title}</h2>
      {text && <p>{text}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn btn-line" onClick={onNo}>{t.cancel}</button>
        <button type="button" className="btn bg-wolf text-white" onClick={onYes}>{t.confirm}</button>
      </div>
    </Sheet>
  );
}

function HomeLink() {
  const { t } = useLang();
  return <Link to="/" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.home}</Link>;
}
