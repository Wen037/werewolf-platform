import { useState } from 'react';
import { dayTexts } from '../day-text.ts';
import { useLang } from '../i18n.tsx';
import { useSeconds } from '../useSeconds.ts';

/** How long one player may talk. */
const TALK_SECONDS = 120;
/** One tap on the small button, for the sheriff or whoever may talk longer. */
const MORE_SECONDS = 30;
const MOST_SECONDS = 600;
/** From here on the alarm clock shakes. */
const RING_SECONDS = 10;

/** The clock that runs in this browser. It outlives a look at another seat in a test room, but not the stage. */
let running: { at: string; endsAt: number; total: number } | null = null;

const RING = 2 * Math.PI * 15;

/** An alarm clock to time whoever is talking. Only on this phone, without a sound: it changes nothing in the game. */
export function TalkTimer({ at }: { at: string }) {
  const { lang } = useLang();
  const t = dayTexts[lang];
  const [clock, setClock] = useState(running?.at === at ? running : null);
  const total = clock?.total ?? TALK_SECONDS;
  const counted = useSeconds(clock?.endsAt ?? null, 0, total);
  const left = clock ? counted : TALK_SECONDS;
  const last = left <= RING_SECONDS;
  /** The first tap starts it, and any later one starts again for the next player. */
  const start = () => run(Date.now() + TALK_SECONDS * 1000, TALK_SECONDS);
  const more = () => {
    const now = Date.now();
    run(Math.min(Math.max(now, clock!.endsAt) + MORE_SECONDS * 1000, now + MOST_SECONDS * 1000), Math.min(total + MORE_SECONDS, MOST_SECONDS));
  };
  const run = (endsAt: number, total: number) => {
    running = { at, endsAt, total };
    setClock(running);
  };
  return (
    <>
      {/* On the left, so that the clock stays under the finger that started it. */}
      {clock && <button type="button" onClick={more} aria-label={t.timerMore(MORE_SECONDS)} className="relative min-h-8 flex-none rounded-full border border-gold/70 bg-gold/15 px-1 text-[13px] font-bold text-gold tabular-nums after:absolute after:-inset-x-0.5 after:-inset-y-2">+{MORE_SECONDS}</button>}
      <button type="button" onClick={start} aria-label={!clock ? t.timerStart(TALK_SECONDS) : t.timerAgain(left)} data-timer={!clock ? 'ready' : left === 0 ? 'over' : last ? 'ringing' : 'running'} className={`grid size-11 flex-none place-content-center ${last && left > 0 ? 'alarm-ring' : ''}`}>
        <svg viewBox="0 0 44 44" aria-hidden="true" className="size-11 overflow-visible" fill="none" strokeLinecap="round">
          <g className={last ? 'fill-[#f0708f] stroke-[#f0708f]' : 'fill-gold stroke-gold'}>
            <path strokeWidth="3" d="M11 37.5 8 41M33 37.5 36 41" />
            <path strokeWidth="1" d="M4.2 13.6A7 7 0 0 1 14.6 4.4ZM39.8 13.6A7 7 0 0 0 29.4 4.4Z" />
            <path strokeWidth="3" d="M22 3.5V7" />
          </g>
          <circle cx="22" cy="24" r="17" className={`${last ? 'fill-[#5a1530]' : 'fill-[#1d1740]'} stroke-white/35`} strokeWidth="1" />
          <circle cx="22" cy="24" r="15" transform="rotate(-90 22 24)" strokeWidth="2.6" strokeDasharray={RING} strokeDashoffset={RING * (1 - left / total)} className={last ? 'stroke-[#f0708f]' : 'stroke-gold'} opacity={left ? 1 : 0} />
          <text x="22" y="24.5" textAnchor="middle" dominantBaseline="central" className="fill-white font-bold tabular-nums" fontSize={left > 99 ? 13 : 16}>{left}</text>
        </svg>
      </button>
    </>
  );
}
