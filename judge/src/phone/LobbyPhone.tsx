import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { findBoard } from '../../shared/boards.ts';
import { SECONDS_MAX, SECONDS_MIN, SECONDS_STEP, steps } from '../../shared/steps.ts';
import { dropTicket } from '../api.ts';
import { BoardList } from '../BoardList.tsx';
import { useLang } from '../i18n.tsx';
import { Confirm, JoinQr, PhoneFrame, SeatColumns, Sheet, useNamedSeats } from '../ui.tsx';
import { VoiceSheet, type Voice } from '../voice.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

type Open = 'qr' | 'board' | 'seconds' | 'voice' | 'close' | { clear: number; name: string } | null;

export function LobbyPhone({ room, live, error, send, voice }: PhoneProps & { voice: Voice }) {
  const { lang, t } = useLang();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>(null);
  const shut = () => setOpen(null);

  const { me, seats } = room;
  const isHost = me.kind === 'host';
  const looks = useNamedSeats(seats, me.seat);
  const empty = seats.filter((s) => s.name === null).map((s) => s.seat);

  const pick = (n: number) => {
    const { name } = seats[n - 1]!;
    if (!live || n === me.seat) return;
    if (name === null || room.test) send({ type: 'sit', seat: n });
    else if (isHost) setOpen({ clear: n, name });
  };
  const leave = () => {
    send({ type: 'leave' });
    dropTicket('phone', room.code);
    navigate('/');
  };
  const quiet = 'btn w-full bg-panel text-ink';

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
          <h1 className="text-[26px]">{room.test ? t.testLobby : isHost ? t.invite : t.findSeat}</h1>
          <p className="mt-1 text-sm text-soft">{room.test ? t.testLobbySub : isHost ? t.inviteSub : t.findSeatSub}</p>
        </div>
        <SeatColumns seats={looks} onPick={pick}>
          <span className="text-sm">{t.seated}</span>
          <strong className="text-3xl tabular-nums">
            {seats.length - empty.length} / {seats.length}
          </strong>
          <span className="text-sm">{empty.length ? t.missing(empty) : t.full}</span>
          {isHost && (
            <>
              {!room.test && <button type="button" className={quiet} onClick={() => setOpen('qr')}>{t.qr}</button>}
              <button type="button" className={quiet} onClick={() => setOpen('voice')}>{voice.on ? t.voiceOn : t.voiceOff}</button>
            </>
          )}
          {me.seat !== null && (
            <button type="button" className="min-h-11 px-3 text-sm font-bold underline" onClick={() => send({ type: 'stand' })}>
              {t.stand}
            </button>
          )}
        </SeatColumns>
        <div className="mt-auto flex flex-col gap-2">
          {isHost && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-line text-[15px]" onClick={() => setOpen('board')}>{t.changeBoard}</button>
              <button type="button" className="btn btn-line text-[15px]" onClick={() => setOpen('seconds')}>{t.settings}</button>
            </div>
          )}
          <StatusLine live={live} error={error} />
          {isHost && !room.voice && !room.test ? (
            <button type="button" className="btn btn-gold" onClick={() => setOpen('voice')}>{t.voiceFirst}</button>
          ) : (
            <button type="button" disabled={!isHost || empty.length > 0 || !live} className="btn btn-gold" onClick={() => send({ type: 'start' })}>
              {empty.length ? t.waitSeats : isHost ? t.startGame : t.waitHost}
            </button>
          )}
          {isHost && (
            <button type="button" className="min-h-11 text-sm font-bold underline" onClick={() => setOpen('close')}>
              {t.closeRoom}
            </button>
          )}
        </div>
      </main>

      {open === 'qr' && (
        <Sheet onClose={shut}>
          <JoinQr code={room.code} password={room.password} />
          <p className="text-center text-xl font-bold tabular-nums">
            {t.room} {room.code} · {t.password} {room.password}
          </p>
          <button type="button" className="btn btn-gold" onClick={shut}>{t.close}</button>
        </Sheet>
      )}
      {open === 'board' && (
        <Sheet onClose={shut}>
          <BoardList value={room.board} onPick={(board) => { send({ type: 'setBoard', board }); shut(); }} />
        </Sheet>
      )}
      {open === 'seconds' && (
        <Sheet onClose={shut}>
          <h2 className="text-xl">{t.settings}</h2>
          <div>
            {room.steps.map((id) => (
              <Stepper key={id} name={steps[id]!.name[lang]} value={room.seconds[id]!} onChange={(seconds) => send({ type: 'setSeconds', step: id, seconds })} />
            ))}
          </div>
          <button type="button" className="btn btn-gold" onClick={shut}>{t.done}</button>
        </Sheet>
      )}
      {open === 'voice' && <VoiceSheet voice={voice} onClose={shut} />}
      {open === 'close' && (
        <Confirm title={t.closeRoom} text={t.closeRoomAsk} onNo={shut} onYes={() => { send({ type: 'close' }); shut(); }} />
      )}
      {open !== null && typeof open === 'object' && (
        <Confirm title={t.clearSeatAsk(open.clear, open.name)} onNo={shut} onYes={() => { send({ type: 'clearSeat', seat: open.clear }); shut(); }} />
      )}
    </PhoneFrame>
  );
}

function Stepper({ name, value, onChange }: { name: string; value: number; onChange: (n: number) => void }) {
  const { t } = useLang();
  const button = 'size-11 text-2xl disabled:opacity-30';
  return (
    <div className="flex min-h-13 items-center justify-between border-b-[1.5px] border-rule">
      <span>{name}</span>
      <span className="flex items-center">
        <button type="button" aria-label={t.less(name)} disabled={value <= SECONDS_MIN} onClick={() => onChange(value - SECONDS_STEP)} className={button}>−</button>
        <strong className="w-15 text-center tabular-nums">{t.secondsOf(value)}</strong>
        <button type="button" aria-label={t.more(name)} disabled={value >= SECONDS_MAX} onClick={() => onChange(value + SECONDS_STEP)} className={button}>+</button>
      </span>
    </div>
  );
}

export function HomeLink() {
  const { t } = useLang();
  return <Link to="/" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.home}</Link>;
}
