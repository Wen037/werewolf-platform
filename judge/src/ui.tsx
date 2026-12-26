import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { renderSVG } from 'uqr';
import { Avatar } from './Avatar.tsx';
import { Face, type SeatFace } from './Face.tsx';
import type { SeatView } from '../shared/protocol.ts';
import { COUNTDOWN } from '../shared/steps.ts';
import type { Failure } from './api.ts';
import type { Guess, Known, Side } from './known.ts';
import { dayTexts } from './day-text.ts';
import { useLang } from './i18n.tsx';
import { Lightning } from './Lightning.tsx';
import { useHold } from './useHold.ts';

export function LangButton() {
  const { t, toggle } = useLang();
  return (
    <button type="button" onClick={toggle} aria-label={t.switchLabel} className="btn-line min-h-11 min-w-12 rounded-lg px-2 text-sm font-bold">
      {t.switchTo}
    </button>
  );
}

/** The name of the site next to its turning red wolf, as on the old werewolf.sg. */
export function Brand() {
  const { t } = useLang();
  return (
    <strong className="flex items-center gap-2 font-serif text-xl font-black">
      <img src="/wolf.webp" alt="" className="size-9 animate-[spin_20s_linear_infinite]" />
      {t.brand}
    </strong>
  );
}

export function Loading() {
  const { t } = useLang();
  return (
    <main className="glow grid min-h-dvh place-content-center justify-items-center gap-5">
      <img src="/wolf.webp" alt="" className="size-24 animate-[spin_4s_linear_infinite]" />
      <p role="status" className="font-bold">{t.connecting}</p>
    </main>
  );
}

/** The rose under glass, behind every screen of a game. */
export function Rose({ big = false, dim = false }: { big?: boolean; dim?: boolean }) {
  return (
    <img
      src="/art/bg-rose.webp"
      alt=""
      draggable={false}
      className={`pointer-events-none fixed left-1/2 -z-20 max-w-none -translate-x-1/2 ${big ? '-top-[2vh] h-[107vh]' : 'top-[78px] w-[580px]'} ${dim ? 'opacity-25' : 'opacity-90'}`}
    />
  );
}

/** Shown next to the title of every page inside. */
export const TitleNote = createContext<ReactNode>(null);

export function PhoneFrame({ title, sub, action, night = false, stormy = false, rose = false, children }: {
  title: string;
  sub?: string;
  action?: ReactNode;
  night?: boolean;
  /** Lightning now and then; only before a game starts. */
  stormy?: boolean;
  rose?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`isolate min-h-(--phone-height) ${night ? 'bg-[#0b0a18] text-[#cdc6df]' : 'glow'}`}>
      {rose && <Rose dim={night} />}
      {stormy && <Lightning />}
      <div className="mx-auto flex min-h-(--phone-height) max-w-md flex-col">
        <header className="flex min-h-15 items-center justify-between gap-2 py-2 pr-4 pl-5 max-[379px]:gap-1 max-[379px]:px-3">
          <div className="flex min-w-0 items-center gap-1">
            <div className="min-w-0 leading-snug">
              <strong className="block truncate text-[17px]">{title}</strong>
              {sub && <span className={`block truncate text-[13px] ${night ? 'text-[#a89eca]' : 'text-soft'}`}>{sub}</span>}
            </div>
            {useContext(TitleNote)}
          </div>
          <div className="flex flex-none items-center gap-2 max-[429px]:gap-1 max-[429px]:[&_.btn-line]:min-w-11 max-[429px]:[&_.btn-line]:px-1.5 max-[429px]:[&_.btn-line]:text-[13px] max-[349px]:[&_.btn-line]:max-w-14 max-[349px]:[&_.btn-line]:leading-tight">
            {action}
            <LangButton />
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export function ErrorText({ error }: { error: Failure | null }) {
  const { t } = useLang();
  return (
    <p role="alert" className="min-h-6 text-center text-[15px] font-bold">
      {error && <><span aria-hidden="true">✕ </span>{error === 'offline' ? t.offlineError : t.errors[error]}</>}
    </p>
  );
}

export type SeatTone = 'empty' | 'normal' | 'away' | 'picked' | 'dim' | 'leaving' | 'night' | 'nightPicked' | 'nightWolf' | 'nightGood' | 'nightGold' | 'nightHit' | 'nightOut';
export interface SeatLook {
  seat: number;
  tag: string;
  tone: SeatTone;
  /** Out of the game, on a seat that shows something else. */
  out?: boolean;
  mine?: boolean;
  /** A small picture at the side of the seat. */
  mark?: ReactNode;
  /** Can be picked, and nothing is picked yet: a ring blinks around the seat. */
  open?: boolean;
  /** Can be picked at night, so the picture is not dark. */
  lit?: boolean;
  /** Cannot be picked right now. */
  dim?: boolean;
  /** A red note under the seat, whatever else it shows. */
  label?: string;
  /** Who it really is, as far as this player may know: in the upper outer corner. */
  known?: Known;
  /** Who this player thinks it is: in the lower outer corner. */
  guess?: Guess;
  /** What a screen reader says, when it is more than the tag. */
  spoken?: string;
  /** In the lobby. */
  avatar?: string;
  /** During a game. */
  face?: SeatFace;
  /** A shield held off this player's own self-destruct today. */
  shielded?: boolean;
  /** Wears the sheriff's badge. */
  sheriff?: boolean;
  /** Runs for sheriff: a raised hand at the seat. */
  runs?: boolean;
}

/** `ring` replaces the green border on your own seat. At night everything stays dark, so nobody's face lights up. */
const tones: Record<SeatTone, { fill: string; edge: string; ring?: string; /** Of the small line under a picture. */ text?: string }> = {
  empty: { fill: 'bg-night/70 text-panel', edge: 'border-dashed border-soft' },
  normal: { fill: 'bg-panel text-ink', edge: 'border-panel' },
  away: { fill: 'bg-[#686475] text-white', edge: 'border-panel' },
  picked: { fill: 'bg-gold text-ink', edge: 'border-gold', text: 'text-gold' },
  dim: { fill: 'bg-[#2a2150] text-soft', edge: 'border-[#4a3f70]' },
  leaving: { fill: 'bg-wolf text-white', edge: 'border-wolf', text: 'text-[#ff8ba3]' },
  night: { fill: 'bg-[#1d1638] text-[#cdc6df]', edge: 'border-[#5b5085]' },
  nightPicked: { fill: 'bg-[#4e4478] text-white', edge: 'border-[#a89eca]' },
  nightWolf: { fill: 'bg-[#42132b] text-[#f0a9bc]', edge: 'border-[#8e3355]', text: 'text-[#f0a9bc]' },
  nightGood: { fill: 'bg-[#1e3148] text-[#bfdcf2]', edge: 'border-[#4e7596]', text: 'text-[#bfdcf2]' },
  nightGold: { fill: 'bg-[#4a3a10] text-[#f0d79a]', edge: 'border-[#a07c26]', text: 'text-[#f0d79a]' },
  nightOut: { fill: 'bg-[#686475]/60 text-[#d9d5e3]', edge: 'border-[#686475]' },
  nightHit: { fill: 'bg-[#1d1638] text-[#cdc6df]', edge: 'border-[3px] border-[#c0426a]', ring: 'border-[#c0426a]', text: 'text-[#f0a9bc]' },
};
/** Your own seat is green, by day and at night, unless something more important colours it. */
const MINE = 'border-[#4fd08f]';
const mineFill: Partial<Record<SeatTone, string>> = { normal: 'bg-[#4fd08f] text-ink', night: 'bg-[#1c5c3e] text-white' };

/** Too wide for a small seat at the usual size, such as 掉一张牌 or Detective. */
const isLong = (tag: string) => [...tag].reduce((n, c) => n + (c > '\u2e80' ? 1 : 0.55), 0) > 3.5;

/** A whole column fits above the footer of a laptop screen, where the sound button is. */
const BIG_SEAT = 'size-[clamp(2.25rem,(102dvh-10.5rem)/var(--rows)-2dvh,6rem)]';

export const robotSeat = (seats: SeatView[]) => seats.find((s) => s.robot)?.seat;

/** Seats 1 to N/2 on the left, the rest on the right, as people sit around the table. */
export function SeatColumns({ seats, robot, big = false, onPick, foot, bare = false, children }: {
  seats: SeatLook[];
  /** The seat of the robot, which says what it is while its picture is held. */
  robot?: number;
  big?: boolean;
  onPick?: (seat: number) => void;
  /** Goes between the last seat on the left and the last on the right, and stays on screen when they do not. */
  foot?: ReactNode;
  /** Hides what is between the seats, because something else shows there. */
  bare?: boolean;
  children: ReactNode;
}) {
  const { lang, t } = useLang();
  const { held, hold } = useHold();
  const half = Math.ceil(seats.length / 2);
  /** More than six on a side leave less room for each. */
  const tight = big && half > 6;
  const column = (list: SeatLook[], side: 'left' | 'right') => (
    <div data-side={side} className={`flex flex-none flex-col ${big ? 'gap-[min(1.25rem,2dvh)]' : `justify-between ${list.some((s) => s.face) ? 'gap-(--gap)' : 'gap-[clamp(0.375rem,1.4dvh,0.75rem)]'}`}`} style={{ '--rows': Math.max(6, half) } as CSSProperties}>
      {list.map((s) => {
        const tone = { ...tones[s.tone], ...(s.mine && mineFill[s.tone] ? { fill: mineFill[s.tone]! } : {}) };
        const className = `relative flex flex-none flex-col items-center justify-center rounded-full leading-tight ${big ? BIG_SEAT : 'size-(--seat,3.25rem)'} ${tone.fill} ${
          s.mine ? `border-[3px] ${tone.ring ?? MINE}` : s.tone === 'nightPicked' ? `border-[3px] ${tone.edge}` : `border-[1.5px] ${tone.edge}`
        } ${s.seat === robot ? 'select-none [-webkit-touch-callout:none]' : ''} ${s.dim ? (s.mine ? 'opacity-70' : 'opacity-40') : s.out ? 'opacity-60' : ''}`;
        const dark = s.tone.startsWith('night');
        // Your own seat says so in its corner.
        const under = (s.mine && s.tag === t.you) || (s.runs && s.tag === dayTexts[lang].running) ? '' : s.tag;
        const face = s.face && !big ? (
          <>
            <Face {...s.face} dark={(dark && !s.lit) || s.tone === 'dim'} />
            {s.mark}
            {s.mine && <span className={`absolute -bottom-0.5 ${side === 'left' ? '-right-1.5' : '-left-1.5'} rounded-full border border-night bg-[#4fd08f] px-1.5 text-[10px] leading-3.5 font-bold text-ink ${dark ? 'brightness-75' : ''}`}>{t.you}</span>}
            {(under || s.label) && (
              <span className={`absolute top-full mt-px flex max-w-24 items-center gap-1 text-[length:clamp(11px,calc(var(--seat)*0.2),13px)] leading-3.5 font-bold whitespace-nowrap over-rose ${tone.text ?? (dark ? 'text-[#cdc6df]' : 'text-white')}`}>
                {under && <span className="truncate">{under}</span>}
                {s.label && <span className="rounded-full bg-[#c81e4a] px-1.5 text-white [text-shadow:none]">{s.label}</span>}
              </span>
            )}
            <strong className={`absolute -top-1.5 ${side === 'left' ? '-right-1.5' : '-left-1.5'} grid h-5.5 min-w-5.5 place-content-center rounded-full border-[1.5px] px-1 text-[15px] leading-none tabular-nums ${dark ? 'border-[#0b0a18]' : 'border-night'} ${tone.fill}`}>{s.seat}</strong>
          </>
        ) : s.avatar !== undefined || s.face ? (
          <>
            {s.face ? <Face {...s.face} dark={dark} /> : <Avatar seed={s.avatar!} className={`size-full ${s.tone === 'away' ? 'opacity-40' : ''}`} />}
            <span className={`absolute -bottom-1.5 flex items-baseline gap-1 rounded-full px-1.5 ${tone.fill} ${tight ? 'max-w-[calc(100%+2.5rem)] text-sm' : big ? 'max-w-[calc(100%+2.5rem)] text-base' : 'max-w-[calc(100%+12px)] text-[11px]'}`}>
              <strong className={`tabular-nums ${big && !tight ? 'text-2xl' : 'text-sm'}`}>{s.seat}</strong>
              <span className="truncate">{s.tag}</span>
            </span>
          </>
        ) : (
          <>
            {s.mark}
            <strong className={`tabular-nums ${tight ? 'text-xl leading-none' : big ? 'text-3xl' : 'text-lg leading-none'}`}>{s.seat}</strong>
            {s.tag && <span className={big && !tight ? 'max-w-[92%] truncate text-base' : isLong(s.tag) ? 'max-w-[108%] truncate text-[10px] tracking-tighter' : 'max-w-[92%] truncate text-[length:calc(var(--seat,3.25rem)*0.23)]'}>{s.tag}</span>}
          </>
        );
        const about = s.seat === robot;
        const inside = <>{about && held && <span role="status" className={`absolute top-0 z-20 w-44 rounded-xl border-[1.5px] border-[#4a3f70] bg-[#1a1433] p-3 text-left text-[15px] leading-snug font-normal text-white shadow-lg [text-shadow:none] ${side === 'left' ? 'left-full ml-2' : 'right-full mr-2'}`}>{t.robotAbout}</span>}{s.open && <span aria-hidden="true" data-open className="seat-ring" />}{face}{s.shielded && <Shield big={big} />}{s.sheriff && <Badge big={big} outer={!big && s.face ? side : null} />}{s.runs && <Hand big={big} side={side} />}{s.known && <KnownLabel known={s.known} big={big} side={side} dark={dark} />}{s.guess && <GuessBadge guess={s.guess} side={side} dark={dark} />}{s.label && (big || !s.face) && <span className="absolute -bottom-3 rounded-full bg-[#c81e4a] px-1.5 text-[11px] leading-4 font-bold whitespace-nowrap text-white">{s.label}</span>}</>;
        return onPick ? (
          <button key={s.seat} type="button" {...(about && hold)} aria-description={about ? t.robotAbout : undefined} onClick={() => onPick(s.seat)} aria-label={s.tag || s.label || s.known || s.guess ? t.seatLabel(s.seat, [s.spoken ?? s.tag, s.known?.full, s.guess?.text, s.label].filter(Boolean).join(t.list)) : t.seatNo(s.seat)} className={className}>
            {inside}
          </button>
        ) : (
          <div key={s.seat} {...(about && hold)} className={className}>{inside}</div>
        );
      })}
      {/* Keeps the rows level when one side has a seat less. */}
      {!big && list.length < half && <div className="size-(--seat,3.25rem) flex-none" />}
    </div>
  );
  return (
    <div className={`flex justify-between gap-3 ${big ? 'items-center' : 'items-stretch'} ${!big && seats.some((s) => s.face) ? 'pb-4' : ''}`}>
      {column(seats.slice(0, half), 'left')}
      <div className={`flex min-w-0 flex-1 flex-col text-center ${bare ? 'invisible' : ''}`}>
        <div className="flex flex-1 flex-col items-center justify-center gap-3">{children}</div>
        {foot && <div className="sticky bottom-3 z-5 flex min-h-(--seat,3.25rem) flex-none items-center justify-center pt-2">{foot}</div>}
      </div>
      {column(seats.slice(half), 'right')}
    </div>
  );
}

/** The height of everything but the seats on a phone by day. */
export const DAY_AROUND = '14.75rem';
/** Seats on a phone during a game fill the height of the screen, with room for a line of text under each. `around` is the height of everything else. */
export const seatSize = (seats: number, around: string) => ({
  '--room': `calc((var(--phone-height) - ${around}) / ${Math.ceil(seats / 2)})`,
  '--seat': 'clamp(2.5rem, calc(var(--room) * 0.74), min(4.75rem, 17.5vw))',
  '--gap': 'clamp(1.125rem, calc(var(--room) - var(--seat)), 2.5rem)',
}) as CSSProperties;

const RING = 2 * Math.PI * 34;
/** The countdown. `most` is where it starts from. */
export function Clock({ left, most, night = false }: { left: number; most: number; night?: boolean }) {
  const { t } = useLang();
  const last = left > 0 && left <= COUNTDOWN;
  return (
    <span role="timer" aria-label={t.left(left)} className={`relative grid size-18 flex-none place-content-center rounded-full ${night ? 'bg-[#15102b]' : 'bg-night/85'}`}>
      <svg viewBox="0 0 72 72" aria-hidden="true" className="absolute inset-0 -rotate-90 fill-none stroke-4">
        <circle cx="36" cy="36" r="34" className={night ? 'stroke-[#342b58]' : 'stroke-[#4a3f70]'} />
        <circle cx="36" cy="36" r="34" strokeLinecap="round" strokeDasharray={RING} strokeDashoffset={RING * (1 - left / Math.max(1, most))}
          className={`transition-[stroke-dashoffset] duration-200 ${left ? '' : 'opacity-0'} ${last ? 'stroke-[#f0708f]' : night ? 'stroke-[#8d80bb]' : 'stroke-gold'}`} />
      </svg>
      <strong aria-hidden="true" className={`relative text-[32px] leading-none tabular-nums ${last ? 'text-[#f7a3b8]' : ''}`}>{left}</strong>
    </span>
  );
}

/** Pills on top for what is known, six corners below for a guess, so nobody takes one for the other. */
const knownFill: Record<Side, string> = { wolf: 'border-[#e58aa5] bg-[#7a1238]', good: 'border-[#8fc4ea] bg-[#1d4f7c]', plain: 'border-[#8fdcb2] bg-[#1b6b43]', baby: 'border-[#f0d79a] bg-[#7d5a12]', third: 'border-[#d3b0f0] bg-[#5b2c86]' };
const guessFill: Record<Side, string> = { wolf: 'bg-[#8a1f45]', good: 'bg-[#2b6f9c]', plain: 'bg-[#237a4f]', baby: 'bg-[#b8892b]', third: 'bg-[#6f3aa3]' };

function KnownLabel({ known, big, side, dark }: { known: Known; big: boolean; side: 'left' | 'right'; dark: boolean }) {
  return (
    <span data-known={known.role} className={`absolute z-1 truncate rounded-full border font-bold text-white [text-shadow:none] ${knownFill[known.side]} ${dark ? 'brightness-75' : ''} ${
      big ? '-top-2 -left-3 px-2 text-base leading-5.5' : `-top-1.5 max-w-[calc(100%-0.125rem)] leading-3.5 ${known.text.length > 4 ? 'px-1 text-[9px]' : 'px-1.5 text-[length:clamp(9px,calc(var(--seat)*0.16),11px)]'} ${side === 'left' ? '-left-3' : '-right-3'}`
    }`}>{known.text}</span>
  );
}

function GuessBadge({ guess, side, dark }: { guess: Guess; side: 'left' | 'right'; dark: boolean }) {
  const hexagon = '[clip-path:polygon(50%_0,100%_25%,100%_75%,50%_100%,0_75%,0_25%)]';
  return (
    <span data-guess className={`absolute -bottom-1 z-1 h-6.5 bg-white/90 p-[1.5px] ${guess.short.length > 2 ? 'w-7.5' : 'w-6'} ${hexagon} ${side === 'left' ? '-left-2.5' : '-right-2.5'} ${dark ? 'brightness-75' : ''}`}>
      <span className={`grid size-full place-content-center leading-none font-bold text-white [text-shadow:none] ${hexagon} ${guessFill[guess.side]} ${guess.short.length > 1 ? 'text-[9.5px] tracking-tighter' : 'text-[13px]'}`}>{guess.short}</span>
    </span>
  );
}

/** On a phone it is halfway down the outer side, between who the player is and who they are thought to be. */
function Badge({ big, outer }: { big: boolean; outer: 'left' | 'right' | null }) {
  return (
    <span className={`absolute ${outer ? `top-1/2 z-1 -translate-y-1/2 ${outer === 'left' ? '-left-3' : '-right-3'}` : '-top-1 -right-1.5'} grid place-content-center rounded-full border-[1.5px] border-night bg-gold ${big ? 'size-8' : 'size-5.5'}`}>
      <svg viewBox="0 0 24 24" aria-hidden className={`fill-ink ${big ? 'size-5' : 'size-3.5'}`}><path d="M12 2l3 6.6 7.2.8-5.3 4.9 1.5 7.1L12 17.8 5.6 21.4l1.5-7.1L1.8 9.4 9 8.6z" /></svg>
    </span>
  );
}

/** A shield on the body, below the face and above the line of text. */
function Shield({ big }: { big: boolean }) {
  return (
    <svg viewBox="0 0 24 24" data-shield aria-hidden="true" className={`absolute left-1/2 z-1 w-[46%] -translate-x-1/2 drop-shadow-[0_1px_3px_#000a] ${big ? 'bottom-[16%]' : 'bottom-[3%]'}`}>
      <path d="M12 2 4 5v7c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V5z" fill="#9cc9ee" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M12 4.4 6.2 6.6V12c0 3.8 2.5 6.4 5.8 7.7z" fill="#5f9fd4" />
    </svg>
  );
}

/** A raised hand on the inner side, towards the table. */
function Hand({ big, side }: { big: boolean; side: 'left' | 'right' }) {
  const lines = 'M7.6 13.5V6.4M11 12V3.6M14.4 12V4.4M17.6 13.5V7.2M7.8 17 4.2 13.2';
  const palm = 'M7.6 12.5h10v3.6a5 5 0 0 1-10 0z';
  return (
    <svg viewBox="0 0 22 24" data-hand aria-hidden="true" className={`absolute z-1 ${big ? 'top-1/4 h-10' : 'top-1/2 h-[calc(var(--seat)*0.4)] -translate-y-1/2'} ${side === 'left' ? (big ? '-right-5' : '-right-3') : `-scale-x-100 ${big ? '-left-5' : '-left-3'}`}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <g stroke="#3a2140" strokeWidth="5.4"><path d={lines} /><path d={palm} /></g>
      <g stroke="#ffe3bd" strokeWidth="2.6"><path d={palm} fill="#ffe3bd" /><path d={lines} /></g>
    </svg>
  );
}

/** Seats with names, for the lobby and the big screen. */
export function useNamedSeats(seats: SeatView[], mine: number | null, night = false): SeatLook[] {
  const { t } = useLang();
  return seats.map((s) => {
    if (s.name === null) return { seat: s.seat, tag: t.emptySeat, tone: 'empty' };
    const tone = night ? 'night' : s.online ? 'normal' : 'away';
    const isMe = s.seat === mine;
    return {
      seat: s.seat,
      tag: isMe ? t.you : s.online ? s.name : t.offline,
      spoken: s.online || isMe ? undefined : `${s.name} ${t.offline}`,
      tone,
      mine: isMe,
      avatar: night ? undefined : s.avatar,
    };
  });
}

export function JoinQr({ code, password }: { code: string; password: string }) {
  const { t } = useLang();
  // The password goes after "#", which browsers never send to a server or write to its logs.
  const svg = renderSVG(`${location.origin}/r/${code}#${password}`, { border: 2 });
  return <img src={`data:image/svg+xml,${encodeURIComponent(svg)}`} alt={t.qrAlt} className="aspect-square w-full" />;
}

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // A finger that slides off a button also ends in a click on the dialog, so the press must start outside too.
  const outside = useRef(false);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onPointerDown={(e) => { outside.current = e.target === e.currentTarget; }}
      onClick={(e) => outside.current && e.target === e.currentTarget && onClose()}
      className="m-auto whitespace-normal w-[min(92vw,380px)] frost p-0 backdrop:bg-black/70"
    >
      <div className="flex max-h-[84dvh] flex-col gap-4 overflow-y-auto p-5">{children}</div>
    </dialog>
  );
}

export function Notice({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <main className="glow flex min-h-dvh flex-col items-center justify-center gap-6 p-6 text-center">
      <h1 className="text-3xl">{text}</h1>
      {children}
    </main>
  );
}

/** Asks once before something that cannot be taken back. Stays open until the server has answered. */
export function Confirm({ title, text, yes, no, busy = false, onYes, onNo }: {
  title: string;
  text?: string;
  /** What the buttons do, in their own words. */
  yes?: string;
  no?: string;
  busy?: boolean;
  onYes: () => void;
  onNo: () => void;
}) {
  const { t } = useLang();
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (asked && !busy) onNo();
  }, [asked, busy, onNo]);
  return (
    <Sheet onClose={onNo}>
      <h2 className="text-xl">{title}</h2>
      {text && <p>{text}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" disabled={asked} className="btn btn-line" onClick={onNo}>{no ?? t.cancel}</button>
        <button type="button" disabled={asked} className="btn btn-red" onClick={() => { onYes(); setAsked(true); }}>{asked ? t.sending : yes ?? t.confirm}</button>
      </div>
    </Sheet>
  );
}
