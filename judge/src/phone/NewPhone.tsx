import { useState } from 'react';
import { HOST_SEAT, type ClaimView } from '../../shared/protocol.ts';
import { isWaiting, Tick } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { PhoneFrame, robotSeat, SeatColumns, Sheet, useNamedSeats } from '../ui.tsx';
import { HomeLink } from './LobbyPhone.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

/** For someone whose old phone died: ask for the old seat back. */
export function NewPhone({ room, live, waiting, error, send, onBack }: PhoneProps & { onBack?: () => void }) {
  const { t } = useLang();
  const { claim } = room.me;
  const [seat, setSeat] = useState<number | null>(null);
  const looks = useNamedSeats(room.seats, claim ?? seat);
  const busy = waiting.length > 0;
  const ask = (n: number | null) => send({ type: 'claim', seat: n });
  const link = 'min-h-11 px-3 text-sm font-bold underline';
  return (
    <PhoneFrame rose title={`${t.room} ${room.code}`} sub={t.gameOnTitle} action={<HomeLink />}>
      <main className="flex flex-1 flex-col gap-4 px-5 pb-5">
        <div>
          <h1 className="text-[26px]">{claim === null ? t.claimPick : t.claimSent(claim)}</h1>
          <p className="mt-1 text-sm text-soft">{claim === null ? t.claimPickText : claim === HOST_SEAT ? t.claimSentHost : t.claimSentText}</p>
        </div>
        <SeatColumns seats={looks} robot={robotSeat(room.seats)} onPick={(n) => claim === null && room.seats[n - 1]!.name !== null && setSeat(n)}>
          {claim === null
            ? <button type="button" aria-pressed={seat === HOST_SEAT} className={link} onClick={() => setSeat(HOST_SEAT)}>{t.claimHost}{seat === HOST_SEAT && <Tick />}</button>
            : <button type="button" disabled={!live || busy} className={link} onClick={() => { setSeat(null); ask(null); }}>{busy ? t.sending : t.claimCancel}</button>}
        </SeatColumns>
        <StatusLine live={live} waiting={waiting} error={error} />
        {claim === null && (
          <button type="button" disabled={!live || busy || seat === null} className="btn btn-gold" onClick={() => ask(seat)}>
            {busy ? t.sending : seat === null ? t.claimPickFirst : t.claimSend(seat)}
          </button>
        )}
        {onBack && claim === null && <button type="button" className={link} onClick={onBack}>{t.back}</button>}
      </main>
    </PhoneFrame>
  );
}

/** Asks the host, or for the host's own place the other players, whether the person really is who they say. */
export function ClaimSheet({ claim, live, waiting, error, send }: { claim: ClaimView } & Omit<PhoneProps, 'room'>) {
  const { t } = useLang();
  const [later, setLater] = useState(false);
  if (later || claim.agreed) return null;
  const busy = isWaiting(waiting, 'answerClaim');
  const answer = (ok: boolean) => send({ type: 'answerClaim', claim: claim.id, ok });
  return (
    <Sheet onClose={() => setLater(true)}>
      <h2 className="text-xl">{t.claimAsk(claim.seat, claim.owner)}</h2>
      <p>{t.claimAskText(claim.name)}</p>
      <p className={`font-bold ${claim.account === 'other' ? 'text-wolf' : ''}`}>{t.claimAccount[claim.account]}</p>
      {claim.seat === HOST_SEAT && <p className="text-sm text-muted">{t.claimTwo}</p>}
      <StatusLine live={live} waiting={waiting} error={error} />
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={!live || busy} className="btn btn-line" onClick={() => answer(false)}>{t.claimNo}</button>
        <button type="button" disabled={!live || busy} className="btn btn-gold" onClick={() => answer(true)}>{busy ? t.sending : t.claimYes}</button>
      </div>
    </Sheet>
  );
}
