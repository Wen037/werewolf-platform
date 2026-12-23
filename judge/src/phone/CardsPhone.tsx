import { useEffect, useState } from 'react';
import { roles } from '../../shared/boards.ts';
import { artOf } from '../art.ts';
import type { CardView, GameView } from '../../shared/protocol.ts';
import { useLang } from '../i18n.tsx';
import { Confirm, PhoneFrame } from '../ui.tsx';
import { canStayAwake } from '../useWakeLock.ts';
import { StatusLine } from './StatusLine.tsx';
import type { Mine, PhoneProps } from './types.ts';

export function CardsPhone({ room, live, busy, error, send, game, me }: PhoneProps & { game: GameView; me: Mine }) {
  const { t } = useLang();
  const [ending, setEnding] = useState(false);
  const two = me.cards.length > 1;
  const isHost = room.me.kind === 'host';
  const away = room.seats.filter((s) => !s.online).map((s) => s.seat);

  return (
    <PhoneFrame rose title={two ? t.yourCards : t.yourCard} sub={`${t.seatNo(room.me.seat!)} · ${t.readyCount(game.ready, room.seats.length)}`}>
      <main className="flex flex-1 flex-col gap-3 px-5 pb-5">
        <HoldCard me={me} seat={room.me.seat!} />
        {two && <p className="text-center text-sm text-soft">{t.orderNote}</p>}
        {!canStayAwake && <p className="text-center text-sm text-soft">{t.stayAwake}</p>}
        {isHost && away.length > 0 && <p className="text-center text-sm font-bold">{t.awayNow(away)}</p>}
        <StatusLine live={live} busy={busy} error={error} />
        <div className="flex gap-3">
          {two && (
            <button type="button" disabled={!live || me.ready} className="btn btn-line flex-1 disabled:opacity-55" onClick={() => send({ type: 'swapCards' })}>
              {t.swapCards}
            </button>
          )}
          <button type="button" disabled={!live || me.ready} className="btn btn-gold flex-1" onClick={() => send({ type: 'ready' })}>
            {me.ready ? t.waitOthers : t.gotIt}
          </button>
        </div>
        {isHost && (
          <div className="flex justify-between text-sm font-bold">
            <button type="button" className="min-h-11 underline" onClick={() => setEnding(true)}>{t.endGame}</button>
            <button type="button" className="min-h-11 underline" onClick={() => send({ type: 'nightfall' })}>{t.nightNow}</button>
          </div>
        )}
      </main>
      {ending && <Confirm title={t.endGame} text={t.endGameAsk} onNo={() => setEnding(false)} onYes={() => send({ type: 'endGame' })} />}
    </PhoneFrame>
  );
}

/** Shows the role only while a finger is on it. Covered, every phone looks the same. */
export function HoldCard({ me, seat }: { me: Mine; seat: number }) {
  const { t } = useLang();
  const [held, setHeld] = useState(false);
  const cover = () => setHeld(false);
  // Load the pictures before the first look, so holding the card never shows a blank.
  useEffect(() => {
    for (const c of me.cards) new Image().src = artOf(c.role) ?? '';
  }, [me.cards]);
  return (
    <button
      type="button"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld(true); }}
      onPointerUp={cover}
      onPointerCancel={cover}
      onLostPointerCapture={cover}
      onBlur={cover}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setHeld(true)}
      onKeyUp={cover}
      onContextMenu={(e) => e.preventDefault()}
      className={`flex min-h-80 flex-1 touch-none flex-col rounded-2xl border-[3px] border-[#cfc6e6] p-5 select-none ${held ? 'bg-white text-ink' : 'bg-transparent'}`}
    >
      {held ? <Shown me={me} seat={seat} /> : (
        <span className="mt-auto [text-shadow:0_1px_8px_#13112a]">
          <strong className="block font-serif text-3xl font-black">{t.hold}</strong>
          <span className="text-[15px]">{t.shield}</span>
        </span>
      )}
    </button>
  );
}

function Shown({ me, seat }: { me: Mine; seat: number }) {
  const { t } = useLang();
  const wolf = me.cards.some((c) => roles[c.role]!.camp === 'wolf');
  const two = me.cards.length > 1;
  return (
    <>
      <span className="flex justify-between text-[15px] font-bold">
        <span>{t.seatNo(seat)}</span>
        <span className={wolf ? 'text-wolf' : ''}>{wolf ? t.wolfCamp : t.goodCamp}</span>
      </span>
      <span className={`flex min-h-0 flex-1 ${two ? 'gap-3' : 'flex-col'}`}>
        {me.cards.map((c, i) => <RoleText key={i} card={c} order={two ? (i ? t.secondCard : t.firstCard) : null} />)}
      </span>
      {me.combos.map((c) => <strong key={c} className="text-lg">{t.combo[c]}</strong>)}
    </>
  );
}

function RoleText({ card, order }: { card: CardView; order: string | null }) {
  const { lang, t } = useLang();
  const role = roles[card.role]!;
  const art = artOf(card.role);
  return (
    <span className="flex min-h-0 min-w-0 flex-1 flex-col justify-end text-center">
      {art && <span className="min-h-0 flex-1 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${art})` }} />}
      {order && <span className="block text-sm text-muted">{order}{card.copied && ` · ${t.copied}`}</span>}
      <strong className={`block font-serif font-black ${order ? 'text-2xl' : 'text-5xl'} ${role.camp === 'wolf' ? 'text-wolf' : ''}`}>{role.name[lang]}</strong>
      <span className={`mt-2 block text-balance ${order ? 'text-sm' : ''}`}>{role.text[lang]}</span>
    </span>
  );
}
