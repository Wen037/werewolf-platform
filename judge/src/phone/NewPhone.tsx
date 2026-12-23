import { useState } from 'react';
import { HOST_SEAT, type ClaimView } from '../../shared/protocol.ts';
import { useLang } from '../i18n.tsx';
import { PhoneFrame, SeatColumns, Sheet, useNamedSeats } from '../ui.tsx';
import { HomeLink } from './LobbyPhone.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

/** For someone whose old phone died: ask for the old seat back. */
export function NewPhone({ room, live, busy, error, send, onBack }: PhoneProps & { onBack?: () => void }) {
  const { t } = useLang();
  const { claim } = room.me;
  const looks = useNamedSeats(room.seats, claim);
  const ask = (seat: number | null) => live && send({ type: 'claim', seat });
  const link = 'min-h-11 px-3 text-sm font-bold underline';
  return (
    <PhoneFrame rose title={`${t.room} ${room.code}`} sub={t.gameOnTitle} action={<HomeLink />}>
      <main className="flex flex-1 flex-col gap-4 px-5 pb-5">
        <div>
          <h1 className="text-[26px]">{claim === null ? t.claimPick : t.claimSent(claim)}</h1>
          <p className="mt-1 text-sm text-soft">{claim === null ? t.claimPickText : claim === HOST_SEAT ? t.claimSentHost : t.claimSentText}</p>
        </div>
        <SeatColumns seats={looks} onPick={(seat) => room.seats[seat - 1]!.name !== null && ask(seat)}>
          {claim === null
            ? <button type="button" disabled={!live} className={link} onClick={() => ask(HOST_SEAT)}>{t.claimHost}</button>
            : <button type="button" disabled={!live} className={link} onClick={() => ask(null)}>{t.claimCancel}</button>}
        </SeatColumns>
        <StatusLine live={live} busy={busy} error={error} />
        {onBack && claim === null && <button type="button" className={link} onClick={onBack}>{t.back}</button>}
      </main>
    </PhoneFrame>
  );
}

/** Asks the host, or for the host's own place the other players, whether the person really is who they say. */
export function ClaimSheet({ claim, live, busy, error, send }: { claim: ClaimView } & Omit<PhoneProps, 'room'>) {
  const { t } = useLang();
  const [later, setLater] = useState(false);
  if (later || claim.agreed) return null;
  const answer = (ok: boolean) => send({ type: 'answerClaim', claim: claim.id, ok });
  return (
    <Sheet onClose={() => setLater(true)}>
      <h2 className="text-xl">{t.claimAsk(claim.seat, claim.owner)}</h2>
      <p>{t.claimAskText(claim.name)}</p>
      {claim.seat === HOST_SEAT && <p className="text-sm text-muted">{t.claimTwo}</p>}
      <StatusLine live={live} busy={busy} error={error} />
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={!live} className="btn btn-line" onClick={() => answer(false)}>{t.claimNo}</button>
        <button type="button" disabled={!live} className="btn btn-gold" onClick={() => answer(true)}>{t.claimYes}</button>
      </div>
    </Sheet>
  );
}
