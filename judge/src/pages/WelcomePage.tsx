import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { JUDGE_ORIGIN } from '../../shared/site.ts';
import type { Me } from '../../shared/protocol.ts';
import { fetchMe, isFrontPage, signInUrl } from '../api.ts';
import { Castle } from '../Castle.tsx';
import { useLang } from '../i18n.tsx';
import { AccountButton } from '../ProfileSheet.tsx';
import { BetaTitle, HowToButton, SiteLinks } from '../SiteInfo.tsx';
import { Brand, LangButton } from '../ui.tsx';
import { roles } from '../../shared/boards.ts';
import { RevealTitle } from '../RevealTitle.tsx';
import { howItWorks } from './welcome-text.ts';

const cast = [
  { role: 'wolf', art: 'wolf-pack' },
  { role: 'witch', art: 'witch' },
  { role: 'seer', art: 'seer' },
  { role: 'hunter', art: 'hunter-clean' },
  { role: 'idiot', art: 'idiot' },
  { role: 'villager', art: 'villager-clean' },
];

/** The front page of werewolf.sg. The game itself lives on judge.werewolf.sg. */
export function WelcomePage() {
  const { lang, t } = useLang();
  const [me, setMe] = useState<Me | null>(null);
  const [role, setRole] = useState('seer');
  const load = () => void fetchMe().then(setMe);
  useEffect(load, []);
  const wide = 'mx-auto max-w-5xl px-5';

  return (
    <div className="bg-[#eff5f6] text-[#0e1b2b]">
      <Castle className="flex min-h-[92dvh] flex-col">
        <header className={`${wide} flex w-full flex-wrap items-center justify-between py-3`}>
          <Brand />
          <div className="-ml-2 flex items-center gap-1 whitespace-nowrap sm:gap-3">
            <Link to="/board" className="flex min-h-11 items-center px-2 text-center font-bold">{t.board}</Link>
            {me?.account ? (
              <AccountButton account={me.account} onSaved={load} />
            ) : (
              me?.signIn && <a href={signInUrl(location.pathname)} className="flex min-h-11 items-center px-2 font-bold">{t.account}</a>
            )}
            <LangButton />
          </div>
        </header>
        <main className={`${wide} my-auto w-full py-8 [text-shadow:0_2px_14px_#04102499]`}>
          <BetaTitle>
            <RevealTitle text={t.slogan} className="text-6xl break-keep max-[379px]:text-5xl md:text-8xl" />
          </BetaTitle>
          <p className="mt-5 max-w-xl text-lg font-bold text-balance md:text-xl">{t.pitch}</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3">
            <a data-hint href={isFrontPage() ? JUDGE_ORIGIN : '/'} className="btn-hero">{t.play}</a>
            <HowToButton className="text-lg" />
          </div>
        </main>
        <div className={`${wide} grid w-full grid-cols-3 items-end gap-x-2 sm:grid-cols-6`}>
          {cast.map((c, i) => (
            <button key={c.role} type="button" onClick={() => setRole(c.role)} aria-pressed={role === c.role} aria-label={roles[c.role]!.name[lang]} className={`flex h-36 items-end justify-center transition-transform sm:h-52 ${role === c.role ? '-translate-y-3' : ''}`}>
              {/* Every other cat stands a little nearer, so they shift against each other. */}
              <img src={`/art/${c.art}.webp`} alt="" className={`sway max-h-full max-w-full object-contain ${i % 2 ? '[--depth:10vw]' : '[--depth:7vw]'}`} />
            </button>
          ))}
        </div>
        <p aria-live="polite" className="border-t border-white/15 bg-[#081a33]/45 px-5 py-4 text-center backdrop-blur-[3px] [text-shadow:0_1px_6px_#041024]">
          <strong className="mr-3 font-serif text-xl font-black text-gold">{roles[role]!.name[lang]}</strong>
          {roles[role]!.text[lang]}
        </p>
      </Castle>

      <section className={`${wide} py-14`}>
        <h2 className="text-3xl md:text-4xl">{t.how}</h2>
        <ol className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {howItWorks.map((s) => (
            <li key={s.title.en} className="border-t-[3px] border-current pt-3">
              <strong className="text-lg">{s.title[lang]}</strong>
              <p className="mt-1 text-[#42596b]">{s.text[lang]}</p>
            </li>
          ))}
        </ol>
      </section>

      <footer className={`${wide} flex flex-col items-center gap-2 pb-10 text-[#42596b]`}>
        <span className="flex items-center gap-3"><img src="/wolf.webp" alt="" className="size-9 animate-[spin_20s_linear_infinite]" />{t.brand}</span>
        <SiteLinks />
      </footer>
    </div>
  );
}
