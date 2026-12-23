import { useEffect, useRef, useState } from 'react';
import { roles } from '../../shared/boards.ts';
import type { ClientMessage, RoomView } from '../../shared/protocol.ts';
import { joinAsScreen, loadTicket, saveTicket } from '../api.ts';
import { Tick, useFlash } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';

/** Only in a test room: switch to anyone's phone, move on, or deal again. */
export function TestBar({ room, live, send }: { room: RoomView; live: boolean; send: (m: ClientMessage) => void }) {
  const { lang, t } = useLang();
  const [wanted, setWanted] = useState<number | null>(null);
  const { tester, game } = room;

  // The server forgets the chosen seat when the connection drops.
  useEffect(() => {
    if (live && wanted !== null) send({ type: 'watch', seat: wanted });
  }, [live, wanted, send]);

  // A new deal has a new `at`, and starts with the cards.
  const dealt = useFlash();
  const asked = useRef(false);
  const at = game?.at;
  useEffect(() => {
    if (asked.current && game?.stage.kind === 'cards') dealt.show();
    asked.current = false;
  }, [at]);

  const openScreen = async () => {
    // Open the tab during the tap, or the browser blocks it.
    const tab = window.open('', '_blank');
    if (loadTicket('screen')?.code !== room.code) {
      const result = await joinAsScreen(room.code, room.password);
      if ('error' in result) return tab?.close();
      saveTicket('screen', result.ticket);
    }
    if (tab) tab.location.href = `/screen/${room.code}`;
  };
  const link = 'min-h-11 px-2 text-sm font-bold underline disabled:opacity-55';

  return (
    <aside aria-label={t.testMode} className="sticky top-0 z-10 border-b-[1.5px] border-gold bg-night">
      <style>{`html { --phone-height: calc(100dvh - ${game ? 98 : 42}px); --bar-top: ${game ? 98 : 42}px }`}</style>
      <div className="mx-auto flex h-10 max-w-md items-center justify-between px-3">
        <strong className="text-sm text-gold">{t.testMode}</strong>
        <span className="flex">
          {game && (
            <>
              <button type="button" className={link} disabled={!live || game.stage.kind === 'over'} onClick={() => send({ type: 'skipStage' })}>{t.testNext}</button>
              <button type="button" className={link} disabled={!live} onClick={() => { asked.current = true; send({ type: 'redeal' }); }}>{dealt.on ? <>{t.testRedealt}<Tick /></> : t.testRedeal}</button>
            </>
          )}
          <button type="button" className={link} onClick={openScreen}>{t.testScreen}</button>
        </span>
      </div>
      {game && (
        <div role="group" aria-label={t.testSeats} className="flex h-14 items-center gap-2 overflow-x-auto px-3 pb-2">
          {tester?.seats.map((s) => {
            const on = s.seat === tester.watching;
            const name = [...new Set(s.roles)].map((id) => roles[id]!.name[lang]).join(' + ');
            return (
              <button
                key={s.seat}
                type="button"
                aria-pressed={on}
                disabled={!live}
                onClick={() => setWanted(s.seat)}
                className={`h-11 flex-none rounded-lg border-[1.5px] px-3 text-sm font-bold whitespace-nowrap first:ml-auto last:mr-auto ${s.acting ? 'border-gold' : 'border-[#5b5085]'} ${on ? 'bg-panel text-ink' : ''}`}
              >
                {s.seat} {name}
                {s.acting && <span className={on ? 'text-wolf' : 'text-gold'}> · {t.testActing}</span>}
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
}
