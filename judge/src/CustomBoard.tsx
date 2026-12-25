import { useState } from 'react';
import { boardProblem, campCounts, castText, choicesOf, customId, findBoard, partners, PLAYERS_MAX, PLAYERS_MIN, roles, skillText, withGuess, type Board, type Camp } from '../shared/boards.ts';
import { artOf } from './art.ts';
import { useLang } from './i18n.tsx';

/**
 * The host sets how many play and picks the wolves and specials; everyone left is a villager.
 * So only the first stepper changes the number of players, and there is nothing to add up.
 */
export function CustomBoard({ board, onChange }: { board: Board; onChange: (id: string) => void }) {
  const { lang, t } = useLang();
  /** What was tapped last, to say what it does. */
  const [last, setLast] = useState<string | null>(null);
  const counts = campCounts(board);
  const guess = !!board.guess;
  const have = (role: string) => board.roles[role] ?? 0;
  const { wolf = 0, villager = 0 } = board.roles;
  const change = (by: Record<string, number>) => onChange(customId({ ...board.roles, ...Object.fromEntries(Object.entries(by).map(([r, n]) => [r, have(r) + n])) }, guess));

  /** Whose place a role takes, and who comes back when it is taken out. */
  const plain = (camp: Camp) => (camp === 'wolf' ? 'wolf' : 'villager');
  const swapsWith = (camp: Camp) => (camp === 'wolf' && !wolf ? 'villager' : plain(camp));
  const toggle = (role: string, camp: Camp) => {
    setLast(role);
    if (have(role)) change({ [role]: -1, [plain(camp)]: 1 });
    else change({ [role]: 1, [swapsWith(camp)]: -1 });
  };

  const nameOf = (role: string) => roles[role]!.name[lang];
  const groups = [
    { camp: 'wolf', title: t.customWolves, note: t.customWolvesNote },
    { camp: 'god', title: t.customGods, note: t.customGodsNote },
    { camp: 'villager', title: t.customVillagers, note: t.customVillagersNote },
  ] as const;

  return (
    <div className="flex flex-col gap-4 pb-4">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
        <span>
          <strong className="block text-lg">{t.guessMode}</strong>
          <span className="block text-[13px] text-muted">{t.guessModeNote}</span>
        </span>
        <input type="checkbox" checked={guess} onChange={() => { setLast(null); onChange(withGuess(board, !guess)); }} className="size-5 flex-none accent-wolf" />
      </label>
      <Count name={t.customPlayers} value={board.players} less={board.players > PLAYERS_MIN && villager > 0} more={board.players < PLAYERS_MAX} onChange={(n) => change({ villager: n })} />
      {groups.map(({ camp, title, note }) => (
        <section key={camp} aria-label={title}>
          {camp === 'wolf'
            ? <Count name={title} value={counts.wolf} less={wolf > 0 && counts.wolf > 1} more={villager > 0} onChange={(n) => change({ wolf: n, villager: -n })} />
            : <h3 className="flex min-h-11 items-center justify-between text-lg font-bold">{title}<span className="w-33 text-center tabular-nums">{counts[camp]}</span></h3>}
          <p className="pb-2 text-[13px] text-muted">{note}</p>
          <div className="grid grid-cols-2 gap-2">
            {choicesOf(camp, guess).map((role) => {
              const on = have(role) > 0;
              return (
                <button key={role} type="button" aria-pressed={on} disabled={!on && !have(swapsWith(camp))} onClick={() => toggle(role, camp)}
                  className={`flex min-h-11 items-center gap-2 rounded-lg border-[1.5px] px-2 py-1 text-left text-sm font-bold disabled:opacity-40 ${on ? 'border-gold bg-gold text-ink' : 'border-rule bg-white/6'}`}>
                  <span aria-hidden="true" className="size-8 flex-none rounded-full bg-[#dcd5ea] bg-size-[170%] bg-top bg-no-repeat" style={{ backgroundImage: `url(${artOf(role)})` }} />
                  {nameOf(role)}
                </button>
              );
            })}
          </div>
          {last && roles[last]!.camp === camp && <p role="status" className="pt-2 text-[13px]"><strong>{nameOf(last)}{t.colon}</strong>{skillText(last, board.id)[lang]}</p>}
        </section>
      ))}
      {villager === 0 && <p className="text-[13px] font-bold">{t.customNoRoom}</p>}
      <p className="text-sm"><strong>{t.players(board.players)}{t.colon}</strong>{castText(board, lang)}</p>
      <p className="text-[13px] text-muted">{(guess ? t.guessRules : t.customRules)(board.players < 12)}</p>
    </div>
  );
}

/** Why the chosen board cannot be used. It stands next to the button that is off because of it. */
export function ProblemText({ board }: { board: string }) {
  const { lang, t } = useLang();
  const problem = boardProblem(findBoard(board)!);
  if (!problem) return null;
  const nameOf = (role = '') => roles[role]?.name[lang] ?? '';
  return <p role="alert" className="font-bold text-wolf">{t.boardProblems[problem.code](nameOf(problem.role), nameOf(partners[problem.role ?? '']))}</p>;
}

function Count({ name, value, less, more, onChange }: { name: string; value: number; less: boolean; more: boolean; onChange: (by: number) => void }) {
  const { t } = useLang();
  const button = 'size-11 text-2xl disabled:opacity-30';
  return (
    <div className="flex min-h-11 items-center justify-between text-lg font-bold">
      <span>{name}</span>
      <span className="flex flex-none items-center">
        <button type="button" aria-label={t.less(name)} disabled={!less} onClick={() => onChange(-1)} className={button}>−</button>
        <output aria-label={name} className="w-11 text-center tabular-nums">{value}</output>
        <button type="button" aria-label={t.more(name)} disabled={!more} onClick={() => onChange(1)} className={button}>+</button>
      </span>
    </div>
  );
}
