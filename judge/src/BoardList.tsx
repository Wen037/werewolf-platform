import { boardProblem, boards, campCounts, castText, customId, findBoard, isCustom } from '../shared/boards.ts';
import { GuideButton } from './BoardGuide.tsx';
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
  /** The guide sits in the top right corner, so the circle to choose a board goes below it. */
  const row = 'flex min-h-20 cursor-pointer items-end justify-between gap-3 py-3';
  const name = 'block pr-22 text-lg leading-snug';
  const corner = 'absolute top-1 -right-5 px-5 text-[13px] text-wolf underline';
  return (
    <div role="radiogroup" aria-label={t.setup}>
      <div className="relative border-b-[1.5px] border-rule">
        <label className={row}>
          <span className="min-w-0 flex-1 self-center">
            <strong className={name}>{t.custom}</strong>
            <span className="block text-[13px] text-muted">{t.customNote}</span>
          </span>
          <input type="radio" name="board" checked={!!custom} onChange={() => onPick(lastCustom())} className="size-5 flex-none accent-wolf" />
        </label>
        <GuideButton board={custom ? value : lastCustom()} className={corner} />
        {custom && <CustomBoard board={custom} onChange={change} />}
      </div>
      {boards.map((b) => {
        const c = campCounts(b);
        return (
          <div key={b.id} className="relative border-b-[1.5px] border-rule">
            <label className={row}>
              <span className="min-w-0 flex-1">
                <strong className={name}>{b.name[lang]}</strong>
                <span className="block text-[13px] text-muted">
                  {t.players(b.players)} · {t.camps(c.wolf, c.god, c.villager)}
                </span>
                <span className="block text-[13px] text-muted">{castText(b, lang)}</span>
              </span>
              <input type="radio" name="board" checked={b.id === value} onChange={() => onPick(b.id)} className="size-5 flex-none accent-wolf" />
            </label>
            <GuideButton board={b.id} className={corner} />
          </div>
        );
      })}
    </div>
  );
}
