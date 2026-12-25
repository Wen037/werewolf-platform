import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { MyAccount } from '../../shared/protocol.ts';
import { fetchMe, loadTicket } from '../api.ts';
import { Castle } from '../Castle.tsx';
import { HintsButton } from '../HintsButton.tsx';
import { useLang } from '../i18n.tsx';
import { AccountButton } from '../ProfileSheet.tsx';
import { BetaBrand, HowToButton, SiteLinks } from '../SiteInfo.tsx';
import { LangButton } from '../ui.tsx';

export function HomePage() {
  const { t } = useLang();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [account, setAccount] = useState<MyAccount | null>(null);
  const load = () => void fetchMe().then((me) => me && setAccount(me.account));
  useEffect(load, []);
  const current = loadTicket('phone');
  const ready = code.length === 4 && password.length === 3;

  const join = (e: FormEvent) => {
    e.preventDefault();
    navigate(`/r/${code}#${password}`);
  };

  return (
    <Castle className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between px-5 py-3">
        <BetaBrand />
        <div className="flex items-center gap-1 whitespace-nowrap sm:gap-3">
          <Link to="/board" className="flex min-h-11 items-center px-2 text-center font-bold">{t.board}</Link>
          {account && <AccountButton account={account} onSaved={load} />}
          <LangButton />
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-5xl items-center gap-8 px-5 pt-8 pb-12 md:min-h-[75dvh] md:grid-cols-[1fr_380px]">
        <div>
          <h1 className="text-5xl break-keep md:text-7xl">{t.slogan}</h1>
        </div>
        <div className="flex flex-col gap-4 frost p-5">
          {current && (
            <Link to={`/r/${current.code}`} data-hint className="btn btn-line flex items-center justify-center">
              {t.backTo(current.code)}
            </Link>
          )}
          <Link to="/new" data-hint={(!current && !ready) || undefined} className="btn btn-gold flex items-center justify-center">
            {t.create}
          </Link>
          <p className="text-center text-sm text-muted">{t.already}</p>
          <form onSubmit={join} className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Digits label={t.code} hint={t.codeHint} length={4} value={code} onChange={setCode} />
              <Digits label={t.password} hint={t.passwordHint} length={3} value={password} onChange={setPassword} />
            </div>
            <button disabled={!ready} data-hint={ready || undefined} className="btn btn-line">
              {t.join}
            </button>
            <Link to="/test" className="flex min-h-11 items-center justify-center text-sm font-bold underline">{t.testLink}</Link>
            <div className="grid grid-cols-2 gap-2 text-sm">
              <HowToButton />
              <HintsButton />
            </div>
          </form>
        </div>
      </main>
      <footer className="mt-auto px-5 pb-8 font-bold [text-shadow:0_1px_6px_#041024]"><SiteLinks /></footer>
    </Castle>
  );
}

function Digits({ label, hint, length, value, onChange }: { label: string; hint: string; length: number; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block text-sm font-bold">
      {label}
      <input
        className="field mt-1 font-normal tabular-nums"
        inputMode="numeric"
        autoComplete="off"
        placeholder={hint}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, length))}
      />
    </label>
  );
}
