import type { GameView, PublicEvent, VoteNote } from '../shared/protocol.ts';
import { dayTexts } from './day-text.ts';
import { useLang } from './i18n.tsx';
import { grouped } from './review-text.ts';

interface Row {
  /** null: nobody. */
  target: number | null;
  by: number[];
  /** Votes that nobody cast. */
  extra?: number;
  /** Has the most votes, alone or with others. */
  top: boolean;
  /** For a screen reader. */
  spoken: string;
}

/** The vote that this news is about, with who was sheriff then. */
export const noteOf = (game: GameView, day: number, e: Extract<PublicEvent, { votes: unknown }>): VoteNote =>
  game.votes.findLast((v) => v.day === day && v.type === e.type && v.round === e.round) ?? { ...e, day, sheriff: game.sheriff };

/** Who voted for whom, the most votes first and nobody last. */
export function VoteList({ note, me, big = false }: { note: VoteNote; me?: number; big?: boolean }) {
  const { lang } = useLang();
  const t = dayTexts[lang];
  // The sheriff's vote counts for more, so the order comes from the score.
  const score = (target: number | null) => note.rows.find((r) => r.target === target)?.score ?? 0;
  const most = Math.max(0, ...note.rows.map((r) => r.score));
  const uncast = note.rows.filter((r) => r.extra && !r.voters.length).map((r): [number, number[]] => [r.target, []]);
  const rows = [...grouped(note.votes), ...uncast]
    .sort(([a], [b]) => Number(a === null) - Number(b === null) || score(b) - score(a) || a! - b!)
    .map(([target, by]) => {
      const extra = note.rows.find((r) => r.target === target)?.extra;
      return { target, by, extra, top: target !== null && score(target) === most, spoken: [by.length ? t.voteLine(target, by) : '', extra ? t.voteExtra(target!, extra) : ''].filter(Boolean).join(' ') };
    });
  return <Rows rows={rows} win={t.voteWon[note.type]} none={t.abstained} sheriff={note.sheriff} me={me} big={big} />;
}

/** Whom each wolf wants to kill, and once that is settled, whom they do. Only the pack is sent this. */
export function PackVotes({ votes, me, sheriff, kill }: { votes: Record<number, number | null>; me: number; sheriff: number | null; kill?: number[] }) {
  const { t } = useLang();
  const groups = grouped(votes);
  const most = Math.max(0, ...groups.map(([target, by]) => (target === null ? 0 : by.length)));
  const rows = groups
    .sort(([a, x], [b, y]) => Number(a === null) - Number(b === null) || y.length - x.length || a! - b!)
    .map(([target, by]) => ({ target, by, top: target !== null && (kill ? kill.includes(target) : by.length === most), spoken: t.killLine(t.killers(by.includes(me), by.filter((x) => x !== me))) + (target === null ? t.noKill : t.seatNo(target)) }));
  return <Rows rows={rows} win={t.kill} none={t.noKill} sheriff={sheriff} me={me} night />;
}

function Rows({ rows, win, none, sheriff, me, big = false, night = false }: { rows: Row[]; win: string; none: string; sheriff: number | null; me?: number; big?: boolean; night?: boolean }) {
  const { lang } = useLang();
  if (!rows.length) return null;
  const tied = rows.filter((r) => r.top).length > 1;
  const seat = (n: number, aim = false) => (
    <span key={n} className={`relative grid flex-none place-content-center rounded-full font-bold tabular-nums ${big ? (aim ? 'size-12 text-2xl' : 'size-10 text-xl') : aim ? 'size-8 text-base' : 'size-6.5 text-sm'} ${
      night ? (aim ? 'bg-[#5a1c39] text-[#ffd3de]' : 'bg-[#4e4478] text-white') : 'bg-panel text-ink'
    } ${n === me ? 'ring-2 ring-[#3f9d6d]' : ''}`}>
      {n}
      {n === sheriff && <Star big={big} />}
    </span>
  );
  return (
    <ul className={`flex w-full flex-col [text-shadow:none] ${big ? 'gap-3' : 'gap-1.5'}`}>
      {rows.map((r) => (
        <li key={r.target} data-votes={r.target ?? 'none'} data-top={r.top || undefined} className={`relative rounded-xl border ${big ? 'px-4 py-3' : 'px-2 py-1.5'} ${r.top ? `mt-1.5 ${night ? 'border-[#8e3355] bg-[#42132b]/70' : 'border-gold/60 bg-white/12'}` : `border-white/12 ${night ? 'bg-[#1a1433]/80' : 'bg-white/6'}`}`}>
          <span className="sr-only">{r.spoken}</span>
          <span aria-hidden="true" className={`flex items-center ${big ? 'gap-4' : 'gap-1.5'}`}>
            {r.target === null
              ? <span className={`grid flex-none place-content-center rounded-full bg-[#686475] font-bold text-white ${big ? 'h-12 min-w-12 px-2 text-lg' : 'h-8 min-w-8 px-1 text-[11px]'}`}>{none}</span>
              : seat(r.target, true)}
            <svg viewBox="0 0 20 14" className={`flex-none ${big ? 'w-8' : 'w-4'} ${night ? 'fill-[#c0426a]' : 'fill-gold'}`}><path d="M8 0v4h12v6H8v4L0 7z" /></svg>
            <span className={`flex min-w-0 flex-wrap ${big ? 'gap-2' : 'gap-1'}`}>{r.by.map((n) => seat(n))}{r.extra && <span data-extra className={`grid flex-none place-content-center rounded-full bg-[#5b2c86] font-bold text-white ${big ? 'h-10 px-3 text-xl' : 'h-6.5 px-2 text-sm'}`}>+{r.extra}</span>}</span>
          </span>
          {r.top && <span aria-hidden="true" className={`absolute left-2 rounded-full font-bold ${big ? '-top-3 px-3 text-base leading-6' : '-top-2 px-1.5 text-[10px] leading-3.5'} ${tied ? 'bg-[#686475] text-white' : night ? 'bg-[#a32c55] text-white' : 'bg-gold text-ink'}`}>{tied ? dayTexts[lang].tied : win}</span>}
        </li>
      ))}
    </ul>
  );
}

const Star = ({ big }: { big: boolean }) => (
  <svg viewBox="0 0 24 24" data-sheriff className={`absolute -top-1.5 -right-1.5 fill-[#ffcf4d] stroke-[#5b3d00] stroke-2 ${big ? 'size-5' : 'size-3.5'}`}><path d="M12 2l3 6.6 7.2.8-5.3 4.9 1.5 7.1L12 17.8 5.6 21.4l1.5-7.1L1.8 9.4 9 8.6z" /></svg>
);
