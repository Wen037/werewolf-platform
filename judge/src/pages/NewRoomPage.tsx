import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { boards } from '../../shared/boards.ts';
import type { Me } from '../../shared/protocol.ts';
import { createRoom, fetchMe, loadProfile, saveProfile, saveTicket, signInUrl, signOut, type Failure } from '../api.ts';
import { BoardList } from '../BoardList.tsx';
import { useLang } from '../i18n.tsx';
import { ProfileField } from '../ProfileField.tsx';
import { ErrorText, PhoneFrame } from '../ui.tsx';

export function NewRoomPage({ test = false }: { test?: boolean }) {
  const { t } = useLang();
  const navigate = useNavigate();
  const [me, setMe] = useState<Me | null>(null);
  const [board, setBoard] = useState(boards[0]!.id);
  const [profile, setProfile] = useState(loadProfile);
  const [error, setError] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchMe().then((found) => {
      setMe(found);
      if (found?.account) setProfile(found.account);
    });
  }, []);

  const open = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await createRoom(board, profile.name, profile.avatar, test);
    setBusy(false);
    if ('error' in result) return setError(result.error);
    saveProfile(profile);
    saveTicket('phone', result.ticket);
    navigate(`/r/${result.ticket.code}`, { replace: true });
  };
  const leave = async () => {
    await signOut();
    setMe((was) => was && { ...was, account: null });
  };

  return (
    <PhoneFrame stormy title={test ? t.testMode : t.create} action={<Link to="/" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.back}</Link>}>
      <h1 className="px-5 pt-2 pb-4 text-[32px]">{t.setup}</h1>
      {test && <p className="px-5 pb-4 text-soft">{t.testIntro}</p>}
      <form onSubmit={open} className="flex flex-1 flex-col rounded-t-2xl bg-panel text-ink">
        <div className="flex-1 px-5 pt-2">
          <BoardList value={board} onPick={setBoard} />
        </div>
        <div className="sticky bottom-0 flex flex-col gap-3 border-t-[1.5px] border-ink bg-panel px-5 pt-3 pb-5">
          {me?.signIn && !me.account ? (
            <>
              <p className="text-sm">{t.signInWhy}</p>
              <a href={signInUrl(test ? '/test' : '/new')} className="btn btn-gold flex items-center justify-center">{t.signIn}</a>
            </>
          ) : (
            <>
              <ProfileField value={profile} onChange={setProfile} />
              {error && <ErrorText error={error} />}
              <button disabled={busy || !profile.name.trim()} className="btn btn-gold">{busy ? t.opening : test ? t.testOpen : t.open}</button>
              {me?.account && <button type="button" onClick={leave} className="min-h-11 text-sm font-bold underline">{t.signOut}</button>}
            </>
          )}
        </div>
      </form>
    </PhoneFrame>
  );
}
