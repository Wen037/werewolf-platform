import { useEffect, useRef, type ReactNode } from 'react';
import { renderSVG } from 'uqr';
import type { SeatView } from '../shared/protocol.ts';
import type { Failure } from './api.ts';
import { useLang } from './i18n.tsx';

export function LangButton() {
  const { t, toggle } = useLang();
  return (
    <button type="button" onClick={toggle} aria-label={t.switchLabel} className="btn-line min-h-11 min-w-12 rounded-lg px-2 text-sm font-bold">
      {t.switchTo}
    </button>
  );
}

export function PhoneFrame({ title, sub, action, night = false, children }: {
  title: string;
  sub?: string;
  action?: ReactNode;
  night?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`min-h-(--phone-height) ${night ? 'bg-[#0b0a18] text-[#cdc6df]' : 'glow'}`}>
      <div className="mx-auto flex min-h-(--phone-height) max-w-md flex-col">
        <header className="flex min-h-15 items-center justify-between gap-2 py-2 pr-4 pl-5">
          <div className="min-w-0 leading-snug">
            <strong className="block truncate text-[17px]">{title}</strong>
            {sub && <span className={`block truncate text-[13px] ${night ? 'text-[#a89eca]' : 'text-soft'}`}>{sub}</span>}
          </div>
          <div className="flex flex-none items-center gap-2">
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
    <p role="alert" className="min-h-6 text-center text-[15px] font-medium">
      {error && (error === 'offline' ? t.offlineError : t.errors[error])}
    </p>
  );
}

export type SeatTone = 'empty' | 'normal' | 'away' | 'night' | 'nightPicked' | 'nightWolf' | 'nightGood' | 'nightGold' | 'nightHit';
export interface SeatLook {
  seat: number;
  tag: string;
  tone: SeatTone;
  mine?: boolean;
  /** What a screen reader says, when it is more than the tag. */
  spoken?: string;
}

/** `ring` is the border of your own seat. At night everything stays dark, so nobody's face lights up. */
const tones: Record<SeatTone, { fill: string; edge: string; ring: string }> = {
  empty: { fill: 'bg-night/70 text-panel', edge: 'border-dashed border-soft', ring: 'border-gold' },
  normal: { fill: 'bg-panel text-ink', edge: 'border-panel', ring: 'border-gold' },
  away: { fill: 'bg-[#686475] text-white', edge: 'border-panel', ring: 'border-gold' },
  night: { fill: 'bg-[#1d1638] text-[#cdc6df]', edge: 'border-[#5b5085]', ring: 'border-[#a89eca]' },
  nightPicked: { fill: 'bg-[#4e4478] text-white', edge: 'border-[#a89eca]', ring: 'border-[#a89eca]' },
  nightWolf: { fill: 'bg-[#42132b] text-[#f0a9bc]', edge: 'border-[#8e3355]', ring: 'border-[#a89eca]' },
  nightGood: { fill: 'bg-[#1e3148] text-[#bfdcf2]', edge: 'border-[#4e7596]', ring: 'border-[#a89eca]' },
  nightGold: { fill: 'bg-[#4a3a10] text-[#f0d79a]', edge: 'border-[#a07c26]', ring: 'border-[#a89eca]' },
  nightHit: { fill: 'bg-[#1d1638] text-[#cdc6df]', edge: 'border-[3px] border-[#c0426a]', ring: 'border-[#c0426a]' },
};

/** Seats 1 to N/2 on the left, the rest on the right, as people sit around the table. */
export function SeatColumns({ seats, big = false, onPick, children }: {
  seats: SeatLook[];
  big?: boolean;
  onPick?: (seat: number) => void;
  children: ReactNode;
}) {
  const { t } = useLang();
  const half = Math.ceil(seats.length / 2);
  const column = (list: SeatLook[]) => (
    <div className={`flex flex-none flex-col ${big ? 'gap-4' : 'gap-2'}`}>
      {list.map((s) => {
        const tone = tones[s.tone];
        const className = `flex flex-none flex-col items-center justify-center rounded-full leading-tight ${big ? 'size-24' : 'size-13'} ${tone.fill} ${
          s.mine ? `border-[3px] ${tone.ring}` : `border-[1.5px] ${tone.edge}`
        }`;
        const inside = (
          <>
            <strong className={`tabular-nums ${big ? 'text-3xl' : 'text-lg leading-none'}`}>{s.seat}</strong>
            {s.tag && <span className={`max-w-[92%] truncate ${big ? 'text-base' : 'text-xs'}`}>{s.tag}</span>}
          </>
        );
        return onPick ? (
          <button key={s.seat} type="button" onClick={() => onPick(s.seat)} aria-label={s.tag ? t.seatLabel(s.seat, s.spoken ?? s.tag) : t.seatNo(s.seat)} className={className}>
            {inside}
          </button>
        ) : (
          <div key={s.seat} className={className}>{inside}</div>
        );
      })}
    </div>
  );
  return (
    <div className="flex items-center justify-between gap-3">
      {column(seats.slice(0, half))}
      <div className="flex min-w-0 flex-1 flex-col items-center gap-3 text-center">{children}</div>
      {column(seats.slice(half))}
    </div>
  );
}

/** Seats with names, for the lobby and the big screen. */
export function useNamedSeats(seats: SeatView[], mine: number | null, night = false): SeatLook[] {
  const { t } = useLang();
  return seats.map((s) => {
    if (s.name === null) return { seat: s.seat, tag: t.emptySeat, tone: 'empty' };
    const tone = night ? 'night' : s.online ? 'normal' : 'away';
    return { seat: s.seat, tag: s.seat === mine ? t.you : s.online ? s.name : t.offline, tone, mine: s.seat === mine, spoken: s.online || s.seat === mine ? undefined : `${s.name} ${t.offline}` };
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
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto w-[min(92vw,380px)] rounded-2xl bg-panel p-0 text-ink backdrop:bg-black/70"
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

export function Confirm({ title, text, onYes, onNo }: { title: string; text?: string; onYes: () => void; onNo: () => void }) {
  const { t } = useLang();
  return (
    <Sheet onClose={onNo}>
      <h2 className="text-xl">{title}</h2>
      {text && <p>{text}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn btn-line" onClick={onNo}>{t.cancel}</button>
        <button type="button" className="btn bg-wolf text-white" onClick={onYes}>{t.confirm}</button>
      </div>
    </Sheet>
  );
}
