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

export function PhoneFrame({ title, sub, action, children }: { title: string; sub?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="glow min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-md flex-col">
        <header className="flex min-h-15 items-center justify-between gap-2 py-2 pr-4 pl-5">
          <div className="min-w-0 leading-snug">
            <strong className="block truncate text-[17px]">{title}</strong>
            {sub && <span className="block truncate text-[13px] text-soft">{sub}</span>}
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

/** Seats 1 to N/2 on the left, the rest on the right, as people sit around the table. */
export function SeatColumns({ seats, mine, big = false, onPick, children }: {
  seats: SeatView[];
  mine: number | null;
  big?: boolean;
  onPick?: (seat: SeatView) => void;
  children: ReactNode;
}) {
  const half = Math.ceil(seats.length / 2);
  const column = (list: SeatView[]) => (
    <div className={`flex flex-none flex-col ${big ? 'gap-4' : 'gap-3'}`}>
      {list.map((s) => (
        <SeatButton key={s.seat} seat={s} mine={s.seat === mine} big={big} onPick={onPick} />
      ))}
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

function SeatButton({ seat: s, mine, big, onPick }: { seat: SeatView; mine: boolean; big: boolean; onPick?: (seat: SeatView) => void }) {
  const { t } = useLang();
  const away = s.name !== null && !s.online;
  const label = s.name === null ? t.emptySeat : mine ? t.you : away ? `${s.name} ${t.offline}` : s.name;
  const look =
    s.name === null
      ? 'border-[1.5px] border-dashed border-soft bg-night/70 text-panel'
      : `${mine ? 'border-[3px] border-gold' : 'border-[1.5px] border-panel'} ${away ? 'bg-[#686475] text-white' : 'bg-panel text-ink'}`;
  const className = `flex flex-none flex-col items-center justify-center rounded-full leading-tight ${big ? 'size-24' : 'size-15'} ${look}`;
  const inside = (
    <>
      <strong className={`tabular-nums ${big ? 'text-3xl' : 'text-lg'}`}>{s.seat}</strong>
      <span className={`max-w-[92%] truncate ${big ? 'text-base' : 'text-xs'}`}>{away ? t.offline : label}</span>
    </>
  );
  if (!onPick) return <div className={className}>{inside}</div>;
  return (
    <button type="button" onClick={() => onPick(s)} aria-label={t.seatLabel(s.seat, label)} aria-pressed={mine} className={className}>
      {inside}
    </button>
  );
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
