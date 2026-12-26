import { useRef } from 'react';
import { boardProblem, boards, campCounts, castText, customId, findBoard, isCustom, modeOf, withMode, type Board, type Mode } from '../shared/boards.ts';
import { GuideButton } from './BoardGuide.tsx';
import { CustomBoard } from './CustomBoard.tsx';
import { useLang } from './i18n.tsx';

const SAVED = 'customBoard';
const FIRST = customId({ wolf: 3, seer: 1, witch: 1, hunter: 1, villager: 3 });
/** A board kept on this device, if it can still be played. */
function kept(key: string): string | null {
  const id = localStorage.getItem(key);
  const board = id && isCustom(id) ? findBoard(id) : undefined;
  return board && !boardProblem(board) ? board.id : null;
}
/** The board this device last put together. */
const lastCustom = () => kept(SAVED) ?? FIRST;
/** Each way to play keeps its own board, so that a look at another way does not lose it. */
const keyOf = (mode: Mode) => `${SAVED}:${mode}`;

/** `onPick` also gets custom boards that cannot be played yet, so check `boardProblem` before using one. */
export function BoardList({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  const { lang, t } = useLang();
  const custom = isCustom(value) ? findBoard(value)! : null;
  const change = (id: string) => {
    if (!boardProblem(findBoard(id)!)) localStorage.setItem(SAVED, id);
    onPick(id);
  };
  /** The board the last change of the way to play gave. The host has put nothing into it yet, so it is not worth keeping. */
  const given = useRef<string | null>(null);
  const changeMode = (from: Board, to: Mode) => {
    const mode = modeOf(from);
    // A board that cannot be played is not kept, but the last one that could be is.
    const mine = boardProblem(from) ? kept(SAVED) : from.id;
    if (mine && mine !== given.current && modeOf(findBoard(mine)!) === mode) localStorage.setItem(keyOf(mode), mine);
    given.current = kept(keyOf(to)) ?? withMode(from, to);
    change(given.current);
  };
  /** The guide sits in the top right corner, so the circle to choose a board goes below it. */
  const row = 'flex min-h-20 cursor-pointer items-end justify-between gap-3 py-3';
  const name = 'block pr-22 text-lg leading-snug';
  const corner = 'absolute top-1 -right-5 px-5 text-[13px] text-wolf underline';
  return (
    <div role="radiogroup" aria-label={t.setup}>
      <div className="relative border-b border-rule">
        <label className={row}>
          <span className="min-w-0 flex-1 self-center">
            <strong className={name}>{t.custom}</strong>
            <span className="block text-[13px] text-muted">{t.customNote}</span>
          </span>
          <input type="radio" name="board" checked={!!custom} onChange={() => onPick(lastCustom())} className="size-5 flex-none accent-wolf" />
        </label>
        <GuideButton board={custom ? value : lastCustom()} className={corner} />
        {custom && <CustomBoard board={custom} onChange={change} onMode={(mode) => changeMode(custom, mode)} />}
      </div>
      {boards.map((b) => {
        const c = campCounts(b);
        return (
          <div key={b.id} className="relative border-b border-rule">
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
