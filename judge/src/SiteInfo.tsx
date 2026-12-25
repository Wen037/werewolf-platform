import { useCallback, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useLang } from './i18n.tsx';
import { guide, releases, siteText, type Release } from './site-text.ts';
import { Sheet } from './ui.tsx';

const latest = releases[0]!;
const SEEN = 'seenVersion';
// Runs when any page opens, before a newcomer can type a name: to them all of it is new, so nothing is news.
if (localStorage.getItem(SEEN) === null && !localStorage.getItem('name')) localStorage.setItem(SEEN, latest.version);

/** Only on the home pages, never during a game. */
export function BetaTag({ className = '' }: { className?: string }) {
  return <span className={`rounded-full bg-gold px-2.5 py-0.5 font-sans text-sm leading-5 font-bold text-ink [text-shadow:none] ${className}`}>Beta</span>;
}

/** The title of a home page, with the tag at its upper right corner. */
export function BetaTitle({ children }: { children: ReactNode }) {
  return (
    <div className="relative w-fit">
      {children}
      <BetaTag className="absolute right-0 bottom-full" />
    </div>
  );
}

function InfoSheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  const { t } = useLang();
  return (
    <Sheet onClose={onClose}>
      <div className="flex flex-col gap-4 text-left text-base font-normal [text-shadow:none]">
        <div>
          <h2 className="text-2xl">{title}</h2>
          {sub && <p className="mt-1 text-[13px] text-muted">{sub}</p>}
        </div>
        {children}
        <div className="sticky -bottom-5 -mx-5 -mb-5 glass-bar p-4">
          <button type="button" className="btn btn-gold w-full" onClick={onClose}>{t.close}</button>
        </div>
      </div>
    </Sheet>
  );
}

function Guide() {
  const { lang } = useLang();
  return guide.map(({ title, lines }) => (
    <section key={title.en}>
      <h3 className="border-b border-rule pb-1 font-bold">{title[lang]}</h3>
      <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[15px]">
        {lines.map((x) => <li key={x.en}>{x[lang]}</li>)}
      </ul>
    </section>
  ));
}

export function HowToButton({ className = '' }: { className?: string }) {
  const { lang } = useLang();
  const t = siteText[lang];
  const [open, setOpen] = useState(false);
  const shut = useCallback(() => setOpen(false), []);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`min-h-11 font-bold underline ${className}`}>{t.guide}</button>
      {open && <InfoSheet title={t.guide} sub={t.guideSub} onClose={shut}><Guide /></InfoSheet>}
    </>
  );
}

function NewsSheet({ title, of, onClose }: { title: string; of: Release[]; onClose: () => void }) {
  const { lang } = useLang();
  return (
    <InfoSheet title={title} onClose={onClose}>
      {of.map((r) => (
        <section key={r.version}>
          <h3 className="flex items-baseline justify-between border-b border-rule pb-1 font-bold">Beta {r.version}<span className="text-[13px] font-normal text-muted tabular-nums">{r.date}</span></h3>
          <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[15px]">
            {r.lines.map((x) => <li key={x.en}>{x[lang]}</li>)}
          </ul>
        </section>
      ))}
    </InfoSheet>
  );
}

/** Opens by itself once after an update, and never again once it is closed. Only where rooms are opened, never during a game. */
export function LatestNews() {
  const { lang } = useLang();
  const [shown, setShown] = useState(() => localStorage.getItem(SEEN) !== latest.version);
  const shut = useCallback(() => {
    localStorage.setItem(SEEN, latest.version);
    setShown(false);
  }, []);
  return shown && <NewsSheet title={siteText[lang].newsNow} of={[latest]} onClose={shut} />;
}

/** The version, and where to report a problem: the bottom of both home pages. */
export function SiteLinks() {
  const { lang } = useLang();
  const t = siteText[lang];
  const [open, setOpen] = useState(false);
  const shut = useCallback(() => setOpen(false), []);
  const link = 'flex min-h-11 items-center underline underline-offset-4';
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 text-sm">
      <button type="button" onClick={() => setOpen(true)} className={link}>Beta {latest.version} · {t.news}</button>
      <Link to="/board?in=bug" className={link}>{t.report}</Link>
      <span>{t.by}</span>
      {open && <NewsSheet title={t.news} of={releases} onClose={shut} />}
    </div>
  );
}
