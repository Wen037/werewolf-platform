import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { JUDGE_ORIGIN } from '../../shared/site.ts';
import type { Me } from '../../shared/protocol.ts';
import { fetchMe, isFrontPage, signInUrl } from '../api.ts';
import { Avatar } from '../Avatar.tsx';
import { Castle } from '../Castle.tsx';
import { useLang } from '../i18n.tsx';
import { Brand, LangButton } from '../ui.tsx';
import { roles } from '../../shared/boards.ts';
import { howItWorks, rules, sides } from './welcome-text.ts';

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
  useEffect(() => void fetchMe().then(setMe), []);
  const wide = 'mx-auto max-w-5xl px-5';

  return (
    <div className="bg-[#eff5f6] text-[#0e1b2b]">
      <Castle className="flex min-h-[92dvh] flex-col">
        <header className={`${wide} flex w-full flex-wrap items-center justify-between py-3`}>
          <Brand />
          <div className="-ml-2 flex items-center gap-1 whitespace-nowrap sm:gap-3">
            <Link to="/board" className="flex min-h-11 items-center px-2 text-center font-bold">{t.board}</Link>
            {me?.account ? (
              <span className="flex items-center gap-2 font-bold"><Avatar seed={me.account.avatar} className="size-9 flex-none" /><span className="max-w-32 truncate max-sm:sr-only">{me.account.name}</span></span>
            ) : (
              me?.signIn && <a href={signInUrl(location.pathname)} className="flex min-h-11 items-center px-2 font-bold">{t.account}</a>
            )}
            <LangButton />
          </div>
        </header>
        <main className={`${wide} my-auto w-full py-8 [text-shadow:0_2px_14px_#04102499]`}>
          <h1 className="text-6xl break-keep md:text-8xl">{t.slogan}</h1>
          <p className="mt-5 max-w-md text-lg text-[#d5e4ea]">{t.intro}</p>
          <a href={isFrontPage() ? JUDGE_ORIGIN : '/'} className="btn btn-gold mt-7 [text-shadow:none] inline-flex min-w-56 items-center justify-center text-xl">{t.play}</a>
        </main>
        <div className={`${wide} grid w-full grid-cols-3 items-end gap-x-2 sm:grid-cols-6`}>
          {cast.map((c, i) => (
            <button key={c.role} type="button" onClick={() => setRole(c.role)} aria-pressed={role === c.role} aria-label={roles[c.role]!.name[lang]} className={`flex h-36 items-end justify-center transition-transform sm:h-52 ${role === c.role ? '-translate-y-3' : ''}`}>
              {/* Every other cat stands a little nearer, so they shift against each other. */}
              <img src={`/art/${c.art}.webp`} alt="" className={`sway max-h-full max-w-full object-contain ${i % 2 ? '[--depth:10vw]' : '[--depth:7vw]'}`} />
            </button>
          ))}
        </div>
        <p aria-live="polite" className="bg-[#081a33] px-5 py-4 text-center">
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

      <section className={`${wide} pb-16`}>
        <h2 className="text-3xl md:text-4xl">{t.rules}</h2>
        <div className="mt-6 grid overflow-hidden rounded-xl text-white md:grid-cols-2">
          {sides.map((s) => (
            <div key={s.title.en} className={`p-6 ${s.wolf ? 'bg-wolf' : 'bg-[#13556e]'}`}>
              <h3 className="font-serif text-2xl font-black">{s.title[lang]}</h3>
              <p className="mt-1">{s.text[lang]}</p>
              <div className="mt-4 flex h-40 items-end justify-center gap-2">
                {s.art.map((a) => <img key={a} src={`/art/${a}.webp`} alt="" loading="lazy" className="max-h-full min-w-0 object-contain" />)}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          {rules.map((group) => (
            <div key={group.title.en}>
              <h3 className="font-serif text-xl font-black">{group.title[lang]}</h3>
              <ul>
                {group.items.map((item) => <li key={item.en} className="border-b border-[#c2d3d9] py-3 text-[15px]">{item[lang]}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <footer className={`${wide} flex items-center justify-center gap-3 pb-10 text-[#42596b]`}>
        <img src="/moon.svg" alt="" className="size-8" />
        {t.brand}
      </footer>
    </div>
  );
}
