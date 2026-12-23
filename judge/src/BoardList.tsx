import { boardProblem, boards, campCounts, castText, customId, findBoard, isCustom } from '../shared/boards.ts';
import { CustomBoard } from './CustomBoard.tsx';
import { useLang } from './i18n.tsx';

const SAVED = 'customBoard';
const FIRST = customId({ wolf: 3, seer: 1, witch: 1, hunter: 1, villager: 3 });
/** The board this device last put together. */
function lastCustom() {
  const saved = localStorage.getItem(SAVED);
  return saved && isCustom(saved) && findBoard(saved) ? saved : FIRST;
}

/** `onPick` also gets custom boards that cannot be played yet, so check `boardProblem` before using one. */
export function BoardList({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  const { lang, t } = useLang();
  const custom = isCustom(value) ? findBoard(value)! : null;
  const change = (id: string) => {
    if (!boardProblem(findBoard(id)!)) localStorage.setItem(SAVED, id);
    onPick(id);
  };
  const row = 'flex min-h-18 cursor-pointer items-center justify-between gap-3 py-3';
  return (
    <div role="radiogroup" aria-label={t.setup}>
      <div className="border-b-[1.5px] border-rule">
        <label className={row}>
          <span className="min-w-0">
            <strong className="block text-lg leading-snug">{t.custom}</strong>
            <span className="block text-[13px] text-muted">{t.customNote}</span>
          </span>
          <input type="radio" name="board" checked={!!custom} onChange={() => onPick(lastCustom())} className="size-5 flex-none accent-wolf" />
        </label>
        {custom && <CustomBoard board={custom} onChange={change} />}
      </div>
      {boards.map((b) => {
        const c = campCounts(b);
        return (
          <label key={b.id} className={`${row} border-b-[1.5px] border-rule`}>
            <span className="min-w-0">
              <strong className="block text-lg leading-snug">{b.name[lang]}</strong>
              <span className="block text-[13px] text-muted">
                {t.players(b.players)} · {t.camps(c.wolf, c.god, c.villager)}
              </span>
              <span className="block text-[13px] text-muted">{castText(b, lang)}</span>
            </span>
            <input type="radio" name="board" checked={b.id === value} onChange={() => onPick(b.id)} className="size-5 flex-none accent-wolf" />
          </label>
        );
      })}
    </div>
  );
}
