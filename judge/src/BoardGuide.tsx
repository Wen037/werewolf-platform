import { useCallback, useState } from 'react';
import { campCounts, castText, findBoard, roles, skillText, type Board, type Camp } from '../shared/boards.ts';
import type { GuardPoison } from '../shared/protocol.ts';
import { artOf } from './art.ts';
import { boardRules, comboGuide, introOf, pointsOf } from './guide-text.ts';
import { useLang } from './i18n.tsx';
import { ShareButton } from './ShareButton.tsx';
import { Sheet } from './ui.tsx';

/** A page with the same text as the sheet, for anyone. The id of a custom board says everything, so its link works too.
 * Without the colons of the id: Cloudflare sends an address with a colon back to itself until the browser gives up. */
const guideLink = (board: string) => `${location.origin}/guide/${board.replaceAll(':', '_')}`;
/** The board that a link from guideLink() is about. */
export const boardOfLink = (id = '') => findBoard(id.replaceAll('_', ':'));

/**
 * Opens what the board is about and what each of its roles does. Shows only the public list of roles, never who has which.
 * Not on the phones of players at night: the bright page would give away whose eyes are open.
 */
export function GuideButton({ board, guardPoison, className = '' }: { board: string; /** What the host of this room picked. */ guardPoison?: GuardPoison; className?: string }) {
  const { lang, t } = useLang();
  const [open, setOpen] = useState(false);
  const shut = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" aria-label={t.guideOf(findBoard(board)!.name[lang])} onClick={() => setOpen(true)} className={`min-h-11 flex-none font-bold ${className}`}>
        {t.guide}
      </button>
      {open && <GuideSheet board={board} guardPoison={guardPoison} onClose={shut} />}
    </>
  );
}

function GuideSheet({ board, guardPoison, onClose }: { board: string; guardPoison?: GuardPoison; onClose: () => void }) {
  const { t } = useLang();
  return (
    <Sheet onClose={onClose}>
      <Guide board={findBoard(board)!} guardPoison={guardPoison} />
      <div className="sticky -bottom-5 -mx-5 -mb-5 glass-bar p-4">
        <button type="button" className="btn btn-gold w-full" onClick={onClose}>{t.close}</button>
      </div>
    </Sheet>
  );
}

export function Guide({ board, guardPoison }: { board: Board; guardPoison?: GuardPoison }) {
  const { lang, t } = useLang();
  const [manual, setManual] = useState(false);
  const url = guideLink(board.id);
  const counts = campCounts(board);
  const intro = introOf(board);
  const titles: Record<Camp, string> = { wolf: t.customWolves, god: t.customGods, villager: t.customVillagers, third: t.customThird };
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-2xl">{board.name[lang]}</h2>
          <p className="mt-1 text-[13px] text-muted">
            {t.players(board.players)}
            {board.cardsEach === 1 && ` · ${t.camps(counts.wolf, counts.god, counts.villager, counts.third)}`}
          </p>
        </div>
        <ShareButton label={t.guideShare} text={t.guideShareText(board.name[lang], board.players, castText(board, lang))} url={url} onManual={() => setManual(true)} className="btn-line flex-none rounded-lg" />
      </div>
      {manual && (
        <div>
          <p role="alert" className="font-bold text-wolf"><span aria-hidden="true">✕ </span>{t.copyFailed}</p>
          <p className="select-all wrap-anywhere text-sm">{url}</p>
        </div>
      )}
      {intro && <p className="text-[15px]">{intro[lang]}</p>}
      <dl className="flex flex-col gap-2 rounded-xl border border-rule bg-white/6 p-3 text-sm">
        {boardRules(board, guardPoison).map(({ title, text }) => (
          <div key={title.en}>
            <dt className="font-bold">{title[lang]}</dt>
            <dd>{text[lang]}</dd>
          </div>
        ))}
      </dl>
      {(['wolf', 'god', 'villager', 'third'] as const).filter((camp) => counts[camp]).map((camp) => (
        <section key={camp}>
          <h3 className={`border-b border-rule pb-1 text-lg font-bold ${camp === 'wolf' ? 'text-wolf' : ''}`}>{titles[camp]}</h3>
          {Object.entries(board.roles).filter(([role]) => roles[role]!.camp === camp).map(([role, n]) => {
            const points = pointsOf(role, board, lang, board.guess ? { ...t.mimicGives, ...t.mimicInPack } : t.mimicGives);
            return (
              <article key={role} className="flex gap-3 border-b border-rule py-3 last:border-0">
                <span aria-hidden="true" className="framed h-32 w-20 flex-none">
                  <span className="absolute inset-x-[8%] top-[11%] bottom-[8%] bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url(${artOf(role)})` }} />
                </span>
                <div className="min-w-0 flex-1">
                  <h4 className="font-bold">{roles[role]!.name[lang]}{n > 1 && ` ×${n}`}</h4>
                  <p className="text-[15px]">{skillText(role, board.id)[lang]}</p>
                  {points.length > 0 && (
                    <ul className="mt-1 list-disc pl-4 text-sm text-muted">
                      {points.map((x) => <li key={x}>{x}</li>)}
                    </ul>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ))}
      {board.cardsEach > 1 && (
        <section>
          <h3 className="border-b border-rule pb-1 text-lg font-bold">{t.guideCombos}</h3>
          {comboGuide.map(({ name, text }) => (
            <article key={name.en} className="border-b border-rule py-3 last:border-0">
              <h4 className="font-bold">{name[lang]}</h4>
              <p className="text-[15px]">{text[lang]}</p>
            </article>
          ))}
        </section>
      )}
    </>
  );
}
