import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CODE_WAIT_SECONDS, type EmailError, type Me, type MyAccount } from '../../shared/protocol.ts';
import { safePath } from '../../shared/site.ts';
import { checkCode, fetchMe, googleUrl, saveProfile, sendCode, type Profile } from '../api.ts';
import { saveMe } from '../board/api.ts';
import { Captcha } from '../Captcha.tsx';
import { useLang } from '../i18n.tsx';
import { ProfileField } from '../ProfileField.tsx';
import { PhoneFrame } from '../ui.tsx';

/** Phones may reload this page while someone reads the email, so the address it went to is kept in this tab. */
const SENT = 'signInEmail';
/** Which address has to wait before it can have another code, and until when. Kept in this tab too. */
const PAUSE = 'signInPause';
interface Pause { email: string; until: number }
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
function loadPause(): Pause | null {
  try {
    return JSON.parse(sessionStorage.getItem(PAUSE) ?? 'null');
  } catch {
    return null;
  }
}

type Problem = EmailError | 'offline' | 'badName' | 'google';

export function SignInPage() {
  const { t, lang } = useLang();
  const [query] = useSearchParams();
  const to = query.get('to') ?? '/';
  const [me, setMe] = useState<Me | null>(null);
  const [checked, setChecked] = useState(false);
  const [email, setEmail] = useState(() => sessionStorage.getItem(SENT) ?? '');
  const [sent, setSent] = useState(email !== '');
  const [code, setCode] = useState('');
  const [pause, setPause] = useState(loadPause);
  const [now, setNow] = useState(Date.now);
  const left = pause && same(pause.email, email) ? Math.ceil((pause.until - now) / 1000) : 0;
  /** Never more than the whole wait, even when the clock of the phone was changed. */
  const wait = Math.min(CODE_WAIT_SECONDS, Math.max(0, left));
  /** Set for a new account, which still needs a name. */
  const [fresh, setFresh] = useState<{ to: string; account: MyAccount; profile: Profile } | null>(null);
  const [problem, setProblem] = useState<Problem | null>(query.get('failed') ? 'google' : null);
  const [busy, setBusy] = useState(false);
  /** From Turnstile. Each works for one code, so `round` then asks for the next. */
  const [pass, setPass] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const proving = !!me?.captcha && !pass;

  const look = () => void fetchMe().then((found) => {
    // Back from Google with a new account.
    if (query.get('name') && found?.account) {
      const safe = safePath(to, location.origin);
      if (found.account.named) return location.replace(safe);
      setFresh({ to: safe, account: found.account, profile: { name: found.account.name, avatar: found.account.avatar } });
    }
    setMe(found);
    setChecked(true);
  });
  useEffect(look, []);
  useEffect(() => {
    if (!wait) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [wait > 0]);
  const hold = (seconds: number) => {
    const next = { email, until: Date.now() + seconds * 1000 };
    sessionStorage.setItem(PAUSE, JSON.stringify(next));
    setNow(Date.now());
    setPause(next);
  };

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setProblem(null);
    const result = await sendCode(email, lang, pass);
    setBusy(false);
    setPass(null);
    setRound((n) => n + 1);
    if ('error' in result) {
      if (result.wait) hold(result.wait);
      return setProblem(result.error);
    }
    sessionStorage.setItem(SENT, email.trim());
    setSent(true);
    setCode('');
    hold(CODE_WAIT_SECONDS);
  };
  const check = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const result = await checkCode(code, to);
    if ('error' in result) {
      setBusy(false);
      return setProblem(result.error);
    }
    sessionStorage.removeItem(SENT);
    const account = result.value.named ? null : (await fetchMe())?.account;
    if (!account) return location.replace(result.value.to);
    setBusy(false);
    // A Google picture comes first, then the face last used on this device, then the one the server gave.
    setFresh({ to: result.value.to, account, profile: { name: localStorage.getItem('name') ?? '', avatar: account.googleAvatar ?? localStorage.getItem('avatar') ?? account.avatar } });
  };
  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    const result = await saveMe(fresh!.profile);
    if ('error' in result) {
      setBusy(false);
      return setProblem(result.error === 'offline' ? 'offline' : 'badName');
    }
    saveProfile({ name: fresh!.profile.name, avatar: fresh!.profile.avatar });
    location.replace(fresh!.to);
  };
  const otherEmail = () => {
    sessionStorage.removeItem(SENT);
    setSent(false);
    setProblem(null);
  };

  const alert = (
    <p role="alert" className="min-h-6 text-center text-[15px] font-bold text-wolf">
      {problem && (problem === 'google' ? t.signInFailed : problem === 'offline' ? t.offlineError : problem === 'badName' ? t.errors.badName : t.signInErrors[problem])}
    </p>
  );

  const captcha = me?.captcha && <Captcha key={round} site={me.captcha} onPass={setPass} onFail={() => setProblem('notHuman')} />;

  return (
    <PhoneFrame title={t.brand} action={<Link to="/" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.back}</Link>}>
      <h1 className="px-5 pt-2 pb-4 text-[32px]">{fresh ? t.signInNameTitle : t.signIn}</h1>
      <main className="flex flex-1 flex-col gap-4 frost rounded-b-none px-5 pt-6 pb-8">
        {fresh ? (
          <form onSubmit={saveName} className="flex flex-col gap-4">
            <p>{t.signInNameNote}</p>
            <ProfileField value={fresh.profile} me={fresh.account} onChange={(profile) => setFresh({ ...fresh, profile })} />
            {alert}
            <button disabled={busy || !fresh.profile.name.trim()} className="btn btn-gold">{busy ? t.saving : t.signInNameSave}</button>
          </form>
        ) : !me ? (
          checked ? (
            <>
              <p role="alert" className="text-center font-bold">{t.offlineError}</p>
              <button type="button" onClick={look} className="btn btn-line">{t.retry}</button>
            </>
          ) : <p role="status" className="text-center">{t.connecting}</p>
        ) : !me.signIn ? (
          <p>{t.signInOff}</p>
        ) : sent && me.email ? (
          <form onSubmit={check} className="flex flex-col gap-4">
            <p className="break-words">{t.signInSent(email)}</p>
            <label className="block text-sm font-bold">
              {t.signInCode}
              <input className="field mt-1 text-center text-2xl tracking-[0.3em] tabular-nums" inputMode="numeric" autoComplete="one-time-code" autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
            </label>
            {alert}
            {wait === 0 && captcha}
            <button disabled={busy || code.length < 6} className="btn btn-gold">{busy ? t.sending : t.account}</button>
            <div className="flex justify-between text-sm font-bold">
              <button type="button" onClick={otherEmail} className="min-h-11 underline">{t.signInOther}</button>
              <button type="button" onClick={() => void send()} disabled={busy || wait > 0 || proving} className="min-h-11 tabular-nums underline disabled:no-underline disabled:opacity-55">{wait ? t.signInAgainIn(wait) : t.signInAgain}</button>
            </div>
          </form>
        ) : (
          <>
            {me.google && <a href={googleUrl(to)} className={`btn ${me.email ? 'btn-line' : 'btn-gold'} flex items-center justify-center`}>{t.signInGoogle}</a>}
            {me.google && me.email && <p className="text-center text-sm text-muted">{t.signInOr}</p>}
            {me.email && (
              <form onSubmit={send} className="flex flex-col gap-4">
                <label className="block text-sm font-bold">
                  {t.signInEmail}
                  <input type="email" required maxLength={254} className="field mt-1 font-normal" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                </label>
                {captcha}
                <button disabled={busy || wait > 0 || proving || !email.trim()} className="btn btn-gold tabular-nums">{busy ? t.sending : wait ? t.signInAgainIn(wait) : proving && problem !== 'notHuman' ? t.signInHuman : t.signInSend}</button>
                <p className="text-center text-sm text-muted">{t.signInEmailNote}</p>
              </form>
            )}
            {alert}
          </>
        )}
      </main>
    </PhoneFrame>
  );
}
