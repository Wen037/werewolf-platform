import { findBoard, roles } from '../../shared/boards.ts';
import { artOf } from '../art.ts';
import { dayTexts } from '../day-text.ts';
import { useLang } from '../i18n.tsx';
import { Sheet, type SeatLook } from '../ui.tsx';

/** Not a role: this player only seems to be on the good side. */
export const GOOD = 'good';

/** Picks what to call another player. Every role on the board is public, so the list tells nobody anything. */
export function MarkSheet({ seat, board, mark, onMark, onClose }: { seat: number; board: string; mark: string | undefined; onMark: (role: string | null) => void; onClose: () => void }) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const choose = (role: string | null) => { onMark(role); onClose(); };
  return (
    <Sheet onClose={onClose}>
      <div>
        <h2 className="text-xl">{t.mark(seat)}</h2>
        <p className="text-sm text-muted">{t.markOnly}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[...Object.keys(findBoard(board)!.roles), GOOD].map((role) => {
          const art = artOf(role);
          return (
            <button key={role} type="button" aria-pressed={mark === role} onClick={() => choose(role)} className={`flex min-h-11 items-center gap-2 rounded-lg border-[1.5px] px-2 py-1 text-left text-sm font-bold ${mark === role ? 'border-gold bg-gold text-ink' : 'border-rule bg-white/6'} ${roles[role]?.camp === 'wolf' && mark !== role ? 'text-wolf' : ''}`}>
              {art && <span aria-hidden="true" className="size-8 flex-none rounded-full bg-[#dcd5ea] bg-size-[170%] bg-top bg-no-repeat" style={{ backgroundImage: `url(${art})` }} />}
              {markName(role, lang)}
            </button>
          );
        })}
      </div>
      <button type="button" disabled={!mark} onClick={() => choose(null)} className="btn btn-line">{t.markClear}</button>
      <button type="button" onClick={onClose} className="btn btn-line">{common.close}</button>
    </Sheet>
  );
}

/** The player's own guess, for the corner of a seat. */
export const guessLook = (role: string | undefined, lang: 'zh' | 'en'): Pick<SeatLook, 'guess'> =>
  role ? { guess: { text: markName(role, lang), wolf: roles[role]?.camp === 'wolf' } } : {};

const markName = (role: string, lang: 'zh' | 'en') => (role === GOOD ? dayTexts[lang].markGood : (roles[role]?.name[lang] ?? ''));
