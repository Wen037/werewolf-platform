import { useState } from 'react';
import { useLang } from '../i18n.tsx';
import { PhoneFrame } from '../ui.tsx';
import { EndGame, HoldCard } from './CardsPhone.tsx';
import { BottomBar } from './BottomBar.tsx';
import type { Mine, PhoneProps } from './types.ts';

export function DawnPhone({ room, live, waiting, error, send, me }: PhoneProps & { me: Mine }) {
  const { t } = useLang();
  const [ending, setEnding] = useState(false);
  return (
    <PhoneFrame rose title={`${t.room} ${room.code}`} sub={t.seatNo(room.me.seat!)}>
      <main className="flex flex-1 flex-col gap-4 px-5">
        <div>
          <h1 className="text-[26px]">{t.dawn}</h1>
          <p className="mt-1 text-sm text-soft">{t.dawnText}</p>
        </div>
        <HoldCard me={me} board={room.board} />
        <BottomBar live={live} waiting={waiting} error={error}>
          {room.me.kind === 'host' && (
            <button type="button" disabled={!live} className="btn btn-gold" onClick={() => setEnding(true)}>{t.endGame}</button>
          )}
        </BottomBar>
      </main>
      {ending && <EndGame busy={waiting.length > 0} onNo={() => setEnding(false)} send={send} />}
    </PhoneFrame>
  );
}
