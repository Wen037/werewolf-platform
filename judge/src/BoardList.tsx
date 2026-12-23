import { boards, campCounts, roles } from '../shared/boards.ts';
import { useLang } from './i18n.tsx';

export function BoardList({ value, onPick }: { value: string; onPick: (id: string) => void }) {
  const { lang, t } = useLang();
  return (
    <div role="radiogroup" aria-label={t.setup}>
      {boards.map((b) => {
        const c = campCounts(b);
        const cast = Object.entries(b.roles).map(([id, n]) => roles[id]!.name[lang] + (n > 1 ? `×${n}` : ''));
        return (
          <label key={b.id} className="flex min-h-18 cursor-pointer items-center justify-between gap-3 border-b-[1.5px] border-rule py-3">
            <span className="min-w-0">
              <strong className="block text-lg leading-snug">{b.name[lang]}</strong>
              <span className="block text-[13px] text-muted">
                {t.players(b.players)} · {t.camps(c.wolf, c.god, c.villager)}
              </span>
              <span className="block text-[13px] text-muted">{cast.join(lang === 'zh' ? '、' : ', ')}</span>
            </span>
            <input type="radio" name="board" checked={b.id === value} onChange={() => onPick(b.id)} className="size-5 flex-none accent-wolf" />
          </label>
        );
      })}
    </div>
  );
}
