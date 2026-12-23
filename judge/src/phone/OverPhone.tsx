import { roles } from '../../shared/boards.ts';
import { artOf } from '../art.ts';
import { dayTexts, type DayStage } from '../day-text.ts';
import { useLang } from '../i18n.tsx';
import { PhoneFrame } from '../ui.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

export type OverStage = Extract<DayStage, { kind: 'over' }>;
export const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export function OverPhone({ room, live, busy, error, send, stage }: PhoneProps & { stage: OverStage }) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const { title, sub } = t.heading(stage);
  const mine = stage.players[room.me.seat! - 1]!;
  const name = (seat: number) => `${common.seatNo(seat)} ${room.seats[seat - 1]!.name}`;
  return (
    <PhoneFrame rose title={`${common.room} ${room.code}`} sub={t.ended}>
      <main className="flex flex-1 flex-col gap-3 px-5 pb-5">
        <div>
          <h1 className="text-4xl">{title}</h1>
          <p className="mt-1 text-sm text-soft">{sub}</p>
        </div>
        <RoleGrid stage={stage} />
        <section className="rounded-2xl bg-panel p-4 text-ink">
          <div className="flex items-start justify-between gap-3">
            <strong>{t.mvp} {stage.mvp.map(name).join(common.list)}</strong>
            <span className="flex-none text-right text-sm text-muted">
              {t.yourScore}
              <strong className="block text-2xl text-ink tabular-nums">{signed(mine.score)}</strong>
            </span>
          </div>
          <p className="mt-2 border-t-[1.5px] border-rule pt-2 text-sm text-muted">{mine.items.map((x) => `${t.points[x.key]} ${signed(x.points)}`).join(lang === 'zh' ? '，' : ', ')}</p>
        </section>
        <div className="mt-auto flex flex-col gap-2">
          <StatusLine live={live} busy={busy} error={error} />
          <button type="button" disabled={!live || room.me.kind !== 'host'} onClick={() => send({ type: 'endGame' })} className="btn btn-gold">{room.me.kind === 'host' ? t.again : t.waitAgain}</button>
        </div>
      </main>
    </PhoneFrame>
  );
}

/** Everyone's role. The game is over, so nothing is secret any more. */
export function RoleGrid({ stage, big = false }: { stage: OverStage; big?: boolean }) {
  const { lang, t } = useLang();
  return (
    <ul className={`grid gap-3 rounded-2xl bg-panel p-4 text-center text-ink ${big ? 'grid-cols-6 text-lg' : 'grid-cols-4 text-[13px]'}`}>
      {stage.players.map((p) => {
        const wolf = p.roles.some((r) => roles[r]!.camp === 'wolf');
        return (
          <li key={p.seat} className="min-w-0">
            <span className={`mx-auto block rounded-full bg-contain bg-center bg-no-repeat ${wolf ? 'bg-[#f3bccb]' : 'bg-[#dcd5ea]'} ${big ? 'size-20' : 'size-13'}`} style={{ backgroundImage: `url(${artOf(p.roles.at(-1)!)})` }} />
            <strong>{t.seatNo(p.seat)}</strong> <span className={wolf ? 'text-wolf' : ''}>{p.roles.map((r) => roles[r]!.name[lang]).join(' + ')}</span>
          </li>
        );
      })}
    </ul>
  );
}
