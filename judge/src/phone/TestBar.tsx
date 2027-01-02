import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { nameOn } from '../../shared/boards.ts';
import type { ClientMessage, RoomView, TesterView, TestMove } from '../../shared/protocol.ts';
import { joinAsScreen, loadTicket, saveTicket } from '../api.ts';
import { Tick, useFlash } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { dayTexts } from '../day-text.ts';
import { reviewTexts, skillLine } from '../review-text.ts';
import { Confirm, Sheet } from '../ui.tsx';

/** Only in a test room: switch to anyone's phone, move on, or deal again. */
export function TestBar({ room, live, send }: { room: RoomView; live: boolean; send: (m: ClientMessage) => void }) {
  const { lang, t } = useLang();
  const [wanted, setWanted] = useState<number | null>(null);
  const [showLog, setShowLog] = useState(false);
  /** The talk that is about to be ended. */
  const [ending, setEnding] = useState('');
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
  const dawn = game?.stage.kind === 'night' && game.stage.part === 'dawn';
  const link = 'min-h-11 px-1.5 text-sm font-bold whitespace-nowrap underline disabled:opacity-55';

  return (
    <aside aria-label={t.testMode} className="sticky top-0 z-10 border-b-[1.5px] border-gold bg-night">
      <style>{`html { --phone-height: calc(100dvh - ${game ? 98 : 42}px); --bar-top: ${game ? 98 : 42}px }`}</style>
      <div className="mx-auto flex h-10 max-w-md items-center justify-between px-3">
        <span className="flex items-center gap-1">
          {/* The room stays open, and the front page offers the way back. */}
          <Link to="/" className={`${link} -ml-1.5 flex items-center`}>{t.testExit}</Link>
          <strong className={`text-sm whitespace-nowrap text-gold ${game ? 'max-[439px]:hidden' : ''}`}>{t.testMode}</strong>
        </span>
        <span className="flex">
          {game && (
            <>
              {/* A talk only ends when the host says so, as in a real room. */}
              {/* The pause before daybreak always runs in full. Going on fast through the night would skip it unseen. */}
              <button type="button" className={link} disabled={!live || game.stage.kind === 'over' || game.stage.kind === 'manual' || dawn} onClick={() => (game.next ? setEnding(game.at) : send({ type: 'skipStage' }))}>{t.testNext}</button>
              <button type="button" className={link} disabled={!live} onClick={() => { asked.current = true; send({ type: 'redeal' }); }}>{dealt.on ? <>{t.testRedealt}<Tick /></> : t.testRedeal}</button>
            </>
          )}
          {tester && game && <button type="button" className={link} onClick={() => setShowLog(true)}>{t.testLog}</button>}
          <button type="button" className={link} onClick={openScreen}>{t.testScreen}</button>
        </span>
      </div>
      {game && (
        <div role="group" aria-label={t.testSeats} className="flex h-14 items-center gap-2 overflow-x-auto px-3 pb-2">
          {tester?.seats.map((s) => {
            const on = s.seat === tester.watching;
            const name = [...new Set(s.roles)].map((id) => nameOn(id, room.board, lang)).join(' + ');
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
      {game?.next && ending === game.at && <Confirm title={dayTexts[lang].nextAsk} text={dayTexts[lang].nextIs(game.next)} onNo={() => setEnding('')} onYes={() => send({ type: 'next' })} />}
      {showLog && tester && <MoveLog tester={tester} board={room.board} onClose={() => setShowLog(false)} />}
    </aside>
  );
}

/** What the tester did and what was made up, so that nobody wonders where a result came from. */
function MoveLog({ tester, board, onClose }: { tester: TesterView; board: string; onClose: () => void }) {
  const { lang, t } = useLang();
  const words = reviewTexts[lang];
  const roleOf = (seat: number) => [...new Set(tester.seats[seat - 1]!.roles)].map((id) => nameOn(id, board, lang)).join(' + ');
  const did = ({ skill, targets, choice }: TestMove) => {
    const at = targets.length ? words.seats(targets) : '';
    if (skill === 'openEyes') return skillLine({ skill, targets, choice }, lang, board);
    if (skill === 'wolfVote' || skill === 'knife') return words.pack('', at || null).replace(/^: /, '');
    return words.did[skill]?.(at, words.gifts[choice ?? ''] ?? '') ?? `${t.skills[skill]?.button ?? dayTexts[lang].skills[skill]?.button ?? ''} ${at}`;
  };
  // Wolves who voted alike share a line.
  const lines = new Map<string, TestMove[]>();
  for (const m of tester.log) {
    const key = JSON.stringify([m.at, m.skill, m.targets, m.you, roleOf(m.seat)]);
    lines.set(key, [...(lines.get(key) ?? []), m]);
  }
  const rounds = new Map<string, TestMove[][]>();
  for (const line of lines.values()) {
    const { night, round } = line[0]!;
    const title = night ? words.night(round) : words.day(round);
    rounds.set(title, [...(rounds.get(title) ?? []), line]);
  }
  return (
    <Sheet onClose={onClose}>
      <h2 className="text-xl">{t.testLogTitle}</h2>
      {!tester.log.length && <p>{t.testLogEmpty}</p>}
      {[...rounds].map(([title, list]) => (
        <section key={title}>
          <h3 className="font-bold">{title}</h3>
          <ul>
            {list.map((line) => {
              const m = line[0]!;
              return (
                <li key={`${m.at}${m.seat}${m.skill}`} className="flex items-baseline justify-between gap-3 py-1">
                  <span>{words.seats(line.map((x) => x.seat))} {roleOf(m.seat)}{t.colon}{did(m)}</span>
                  <span className={`flex-none text-sm ${m.you ? 'font-bold text-wolf' : 'text-muted'}`}>{m.you ? t.testYou : t.testMade}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="text-sm text-muted">{t.testLogRules}</p>
      <button type="button" className="btn btn-gold" onClick={onClose}>{t.close}</button>
    </Sheet>
  );
}
