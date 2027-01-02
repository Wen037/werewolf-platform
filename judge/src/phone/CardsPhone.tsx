import { useEffect, useRef, useState, type ComponentProps, type RefObject } from 'react';
import { nameOn, roles, skillText } from '../../shared/boards.ts';
import { artOf, frameFiles } from '../art.ts';
import { GuideButton } from '../BoardGuide.tsx';
import type { CardView, GameView, SeatView } from '../../shared/protocol.ts';
import { dayTexts } from '../day-text.ts';
import { skillLine } from '../review-text.ts';
import { isWaiting, Label, useDone } from '../feedback.tsx';
import { useHints } from '../hints.ts';
import { useLang } from '../i18n.tsx';
import { learnedFrom, pastLines } from '../past-text.ts';
import { Confirm, DAY_AROUND, PhoneFrame, seatSize } from '../ui.tsx';
import { canStayAwake } from '../useWakeLock.ts';
import { BottomBar } from './BottomBar.tsx';
import type { Mine, PhoneProps } from './types.ts';

export function CardsPhone({ room, live, waiting, done, error, send, game, me }: PhoneProps & { game: GameView; me: Mine }) {
  const { t } = useLang();
  const [ask, setAsk] = useState<'end' | 'night' | null>(null);
  const hints = useHints().on;
  /** Has looked at the card at least once. */
  const [looked, setLooked] = useState(false);
  const swapped = useDone(done, 'swapCards');
  const missing = room.seats.length - game.ready;
  const two = me.cards.length > 1;
  const guess = !!me.neighbour;
  const isHost = room.me.kind === 'host';

  return (
    <PhoneFrame rose title={two ? t.yourCards : guess ? t.nextCard : t.yourCard} sub={`${t.seatNo(room.me.seat!)} · ${t.readyCount(game.ready, room.seats.length)}`}>
      <main className="flex flex-1 flex-col gap-3 px-5">
        <HoldCard me={me} seat={room.me.seat!} board={room.board} hint={!looked && !me.ready} onHeld={() => setLooked(true)} />
        {two && <p className="text-center text-sm text-soft">{t.orderNote}</p>}
        {!canStayAwake && <p className="text-center text-sm text-soft">{t.stayAwake}</p>}
        {isHost && <AwayNow seats={room.seats} />}
        <div className={`flex text-sm font-bold ${isHost ? 'justify-between gap-2' : 'justify-center'}`}>
          {isHost && <button type="button" className="min-h-11 underline" onClick={() => setAsk('end')}>{t.endGame}</button>}
          <GuideButton board={room.board} picked={room} className="underline" />
          {isHost && <button type="button" className="min-h-11 underline" onClick={() => setAsk('night')}>{guess ? t.talkNow : t.nightNow}</button>}
        </div>
        <BottomBar live={live} waiting={waiting} error={error} note={swapped ? t.swappedNote : !hints ? undefined : me.ready ? (guess ? t.tips.talkFirst : t.tips.dark) : looked ? undefined : t.tips.hold}>
          <div className="flex gap-3">
            {two && (
              <button type="button" disabled={!live || me.ready || waiting.length > 0} data-on={swapped || undefined} className="btn btn-line flex-1" onClick={() => send({ type: 'swapCards' })}>
                <Label sending={isWaiting(waiting, 'swapCards')} done={swapped} doneText={t.swapped}>{t.swapCards}</Label>
              </button>
            )}
            <button type="button" disabled={!live || me.ready || waiting.length > 0} data-on={me.ready || undefined} data-glow={(looked && !me.ready) || undefined} className="btn btn-gold flex-1" onClick={() => send({ type: 'ready' })}>
              <Label sending={isWaiting(waiting, 'ready')} done={me.ready} doneText={t.waitOthers}>{t.getReady}</Label>
            </button>
          </div>
        </BottomBar>
      </main>
      {ask === 'end' && <EndGame busy={waiting.length > 0} onNo={() => setAsk(null)} send={send} />}
      {ask === 'night' && <NightNow guess={guess} missing={missing} busy={waiting.length > 0} onNo={() => setAsk(null)} send={send} />}
    </PhoneFrame>
  );
}

/** Tells the host whose phone is away before the game goes on. */
export function AwayNow({ seats }: { seats: SeatView[] }) {
  const { t } = useLang();
  const away = seats.filter((s) => !s.online).map((s) => s.seat);
  return away.length > 0 && <p className="text-center text-sm font-bold">{t.awayNow(away)}</p>;
}

/** Goes on although some have not looked at their cards. `missing` is how many. */
export function NightNow({ guess, missing, busy, onNo, send }: { guess: boolean; missing: number; busy: boolean; onNo: () => void; send: PhoneProps['send'] }) {
  const { t } = useLang();
  return <Confirm title={guess ? t.talkNow : t.nightNow} text={guess ? t.talkNowAsk(missing) : t.nightNowAsk(missing)} yes={guess ? t.talkNowYes : t.nightNowYes} no={t.nightNowNo} busy={busy} onNo={onNo} onYes={() => send({ type: 'nightfall' })} />;
}

export function EndGame({ busy, onNo, send }: { busy: boolean; onNo: () => void; send: PhoneProps['send'] }) {
  const { t } = useLang();
  return <Confirm title={t.endGame} text={t.endGameAsk} yes={t.endGameYes} no={t.endGameNo} busy={busy} onNo={onNo} onYes={() => send({ type: 'endGame' })} />;
}

/** Shows the role only while a finger is on it. Covered, every phone looks the same. */
export function HoldCard({ me, seat, board, hint, onHeld, playing }: { me: Mine; seat: number; board: string; hint: boolean; onHeld?: () => void; playing?: 'in' | 'out' }) {
  const { t } = useLang();
  const { held, hold, record } = useHold(me);
  useEffect(() => { if (held) onHeld?.(); }, [held, onHeld]);
  return (
    <button
      type="button"
      {...hold}
      data-glow={hint || undefined}
      className="hold flex min-h-80 flex-1 touch-none flex-col rounded-2xl border-[3px] border-[#cfc6e6] p-4 select-none"
    >
      {held && <Shown me={me} playing={playing} seat={seat} board={board} nights={!!playing} record={record} />}
      <span className="mt-auto [text-shadow:0_1px_8px_#13112a]">
        <strong className="block font-serif text-2xl font-black">{t.hold}</strong>
      </span>
    </button>
  );
}

/**
 * The same card by day, from a button in the corner. While the button is held it floats between the two columns of seats,
 * where the labels of who is who come up too.
 */
export function PeekButton({ me, out, seat, seats, board, turns, nights, onHeld }: { me: Mine; out: boolean; seat: number; seats: number; board: string; /** Tells a player who was not turned so. */ turns: boolean; /** There was a night already. */ nights: boolean; onHeld: (held: boolean) => void }) {
  const { lang } = useLang();
  const { held, hold, record } = useHold(me);
  useEffect(() => onHeld(held), [held, onHeld]);
  return (
    <>
      <button type="button" {...hold} className="btn-line min-h-11 touch-none rounded-lg px-2.5 text-sm font-bold select-none">{dayTexts[lang].peek}</button>
      {held && (
        <div className="fixed inset-x-0 top-[calc(var(--bar-top,0px)+3.75rem)] bottom-0 z-20 mx-auto flex max-w-md px-[calc(var(--seat)+1.875rem)] py-3" style={seatSize(seats, DAY_AROUND)}>
          <span className="over-rose flex min-w-0 flex-1 px-1.5 pt-3">
            <Shown me={me} playing={out ? 'out' : 'in'} seat={seat} board={board} turns={turns} nights={nights} record={record} />
          </span>
        </div>
      )}
    </>
  );
}

/** Shows something only while a finger is on it. */
export function useHold(me: Mine) {
  const [held, setHeld] = useState(false);
  /** A long record scrolls when the finger that holds the button moves. */
  const record = useRef<HTMLSpanElement>(null);
  const lastY = useRef(0);
  const cover = () => setHeld(false);
  // Load the pictures before the first look, so holding the card never shows a blank.
  const next = me.neighbour?.role;
  useEffect(() => {
    for (const src of [...frameFiles, ...[...[...me.lost, ...me.cards].map((c) => c.role), ...(next ? [next] : [])].map((role) => artOf(role) ?? '')]) new Image().src = src;
  }, [me.lost, me.cards, next]);
  const hold: ComponentProps<'button'> = {
    onPointerDown: (e) => { e.currentTarget.setPointerCapture(e.pointerId); lastY.current = e.clientY; setHeld(true); },
    onPointerMove: (e) => {
      if (record.current && e.buttons) record.current.scrollTop += (lastY.current - e.clientY) * 2;
      lastY.current = e.clientY;
    },
    onPointerUp: cover,
    onPointerCancel: cover,
    onLostPointerCapture: cover,
    onBlur: cover,
    onKeyDown: (e) => (e.key === ' ' || e.key === 'Enter') && setHeld(true),
    onKeyUp: cover,
    onContextMenu: (e) => e.preventDefault(),
  };
  return { held, hold, record };
}

/** Small, with the same layout and colours for every role, so a neighbour cannot tell them apart. */
function Shown({ me, playing, seat, board, turns = false, nights = false, record }: { me: Mine; /** Once the game is on: whether this player is still in it. */ playing?: 'in' | 'out'; seat: number; board: string; turns?: boolean; nights?: boolean; record: RefObject<HTMLSpanElement | null> }) {
  const { lang, t } = useLang();
  /** In the order they are played, with the lost ones, which still count for the side. */
  const cards = [...me.lost, ...me.cards];
  const wolf = cards.some((c) => roles[c.role]!.camp === 'wolf');
  const third = cards.some((c) => roles[c.role]!.camp === 'third');
  const two = cards.length > 1;
  const stateOf = (i: number): 'gone' | 'inUse' | undefined => (!two || !playing ? undefined : playing === 'out' || i < me.lost.length ? 'gone' : i === me.lost.length ? 'inUse' : undefined);
  const orderOf = (i: number) => ({ gone: t.cardGone, inUse: t.cardInUse, none: i ? t.secondCard : t.firstCard })[stateOf(i) ?? 'none'];
  const { neighbour, opened } = me;
  /** This player knows only the next one's role, not their own. */
  const unaware = !!neighbour && !me.cards.length;
  const past = pastLines(me.past, seat, lang, board);
  const learned = learnedFrom(me.past);
  return (
    <span className="flex min-h-0 min-w-0 flex-1 flex-col items-center gap-3 pb-3">
      <span className="flex h-[min(240px,40dvh-110px)] max-w-full flex-none justify-center gap-3">
        {cards.map((c, i) => <SmallCard board={board} key={i} card={c} state={stateOf(i)} order={two ? orderOf(i) : neighbour ? t.yourCard : null} number={c.role === 'seer' ? me.order : null} />)}
        {neighbour && <SmallCard board={board} card={{ role: neighbour.role, copied: false }} order={t.nextIs(neighbour.seat)} big={unaware} />}
        {learned && <SmallCard board={board} card={{ role: learned.role, copied: false }} order={t.mimicFrom(learned.seat)} />}
      </span>
      <span ref={record} className={`block w-full max-w-72 overflow-y-auto ${two ? 'min-h-36' : 'min-h-27'} rounded-xl bg-[#13112a]/85 px-3 py-2 text-left text-[13px] leading-snug text-soft`}>
        {me.turned && <strong className="block text-[15px] text-[#ff7d97]">{dayTexts[lang].turnedYes}</strong>}
        {turns && !me.turned && <strong className="block">{dayTexts[lang].turnedNo}</strong>}
        {me.drawn.map((d, i) => <strong key={i} className="block">{dayTexts[lang].drawn(skillLine(d, lang, board))}</strong>)}
        {unaware && <span className="block">{opened ? t.ownWrong + (lang === 'zh' ? '。' : '.') : t.ownUnknown}</span>}
        {!unaware && <span className="block">{[...(me.turned ? [] : [wolf ? t.wolfCamp : third ? t.thirdCamp : t.goodCamp]), ...me.combos.map((c) => t.combo[c])].join(' · ')}</span>}
        {cards.map((c, i) => (
          <span key={i} className="mt-1 block">
            {two && <strong className={stateOf(i) === 'inUse' ? 'text-[#6fe0a5]' : undefined}>{nameOn(c.role, board, lang)}{t.colon}</strong>}{skillText(c.role, board)[lang]}
          </span>
        ))}
        {(me.armed || me.knife !== null) && <span className="mt-1 block">{me.armed || me.knife ? t.armed : t.unarmed}{me.armed && ` ${t.armedPack(me.armed)}`}</span>}
        {me.order && <span className="mt-1 block">{t.seerOrder(me.order)}</span>}
        {learned && <span className="mt-1 block">{t.mimicked(learned.seat, nameOn(learned.role, board, lang))}{t.colon}{(neighbour && t.mimicInPack[learned.role]) || t.mimicGives[learned.role] || t.mimicNothing}</span>}
        {!past.length && nights && <span className="mt-2 block border-t border-[#4a3f70] pt-1">{t.noPast}</span>}
        {past.length > 0 && (
          <span className="mt-2 block border-t border-[#4a3f70] pt-1">
            <strong className="block">{t.pastTitle}</strong>
            {past.map(({ night, text }, i) => <span key={i} className="mt-0.5 flex gap-2"><span className="w-12 flex-none">{night}</span><span className="wrap-anywhere text-panel">{text}</span></span>)}
          </span>
        )}
      </span>
    </span>
  );
}

/** `number` tells two Seers apart: the judge calls them one after the other. */
function SmallCard({ card, board, state, order, number = null, big = !order }: { card: CardView; board: string; /** With two cards each. Which one is in use is public, so the colour tells a neighbour nothing new. */ state?: 'gone' | 'inUse'; order: string | null; number?: number | null; big?: boolean }) {
  const { lang, t } = useLang();
  const art = artOf(card.role);
  return (
    <span data-state={state} className={`framed block h-full min-w-0 text-center ${big ? 'w-[140px]' : 'w-28'}`}>
      {/* Below the sun, and the name above the corners. */}
      <span className="flex h-full flex-col px-1 pt-[min(15cqw,12cqh)] pb-[min(15cqw,12cqh)]">
        <span className="mx-[4cqw] min-h-0 flex-1 bg-contain bg-center bg-no-repeat" style={{ backgroundImage: art ? `url(${art})` : undefined }} />
        {order && <span className="over-rose block text-xs text-muted in-data-[state=inUse]:font-bold in-data-[state=inUse]:text-[#6fe0a5]">{order}{card.copied && ` · ${t.copied}`}</span>}
        <strong className={`over-rose block font-serif leading-tight font-black ${big ? 'text-xl' : 'text-base'}`}>
          {nameOn(card.role, board, lang)}
          {number && <> <span className="align-[-0.12em] text-[1.9em] leading-none text-gold tabular-nums">{number}</span></>}
        </strong>
      </span>
    </span>
  );
}
