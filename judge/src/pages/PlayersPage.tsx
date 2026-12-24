import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { NAME_MAX, type Player } from '../../shared/protocol.ts';
import { fetchPlayers, renamePlayer, type Failure } from '../api.ts';
import { Avatar } from '../Avatar.tsx';
import { useLang } from '../i18n.tsx';
import { ErrorText, PhoneFrame } from '../ui.tsx';

/** For admins: everyone with an account, newest first, and the only way to change a name later. */
export function PlayersPage() {
  const { t } = useLang();
  const [search, setSearch] = useState('');
  const [players, setPlayers] = useState<Player[] | null>(null);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<'notAdmin' | 'offline' | null>(null);

  const load = useCallback(async (text: string, before?: number, stale: () => boolean = () => false) => {
    const found = await fetchPlayers(text, before);
    if (stale()) return;
    if (typeof found === 'string') return setProblem(found);
    setProblem(null);
    setPlayers((was) => (before && was ? [...was, ...found.players] : found.players));
    setMore(found.more);
  }, []);
  useEffect(() => {
    let old = false;
    // Waits for a pause in the typing.
    const timer = setTimeout(() => void load(search, undefined, () => old), search ? 300 : 0);
    return () => {
      old = true;
      clearTimeout(timer);
    };
  }, [search, load]);

  return (
    <PhoneFrame title={t.playersPage} action={<Link to="/" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.back}</Link>}>
      <main className="mt-2 flex flex-1 flex-col gap-4 rounded-t-2xl bg-panel px-5 pt-6 pb-8 text-ink">
        {problem === 'notAdmin' ? <p role="alert">{t.playersAdminOnly}</p> : (
          <>
            <p className="text-sm">{t.playersNote}</p>
            <label className="block text-sm font-bold">
              {t.playersSearch}
              <input type="search" className="field mt-1 font-normal" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            {problem && <><ErrorText error={problem} /><button type="button" onClick={() => void load(search)} className="btn btn-line">{t.retry}</button></>}
            {players?.length === 0 && <p>{t.playersNone}</p>}
            <ul className="divide-y divide-ink/20">
              {players?.map((p) => <Row key={p.id} player={p} onRenamed={(name) => setPlayers((all) => all!.map((x) => (x.id === p.id ? { ...x, name } : x)))} />)}
            </ul>
            {more && players && <button type="button" onClick={() => void load(search, players.at(-1)!.id)} className="btn btn-line">{t.playersMore}</button>}
          </>
        )}
      </main>
    </PhoneFrame>
  );
}

function Row({ player, onRenamed }: { player: Player; onRenamed: (name: string) => void }) {
  const { lang, t } = useLang();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const done = await renamePlayer(player.id, draft!);
    setBusy(false);
    if ('error' in done) return setError(done.error);
    setDraft(null);
    onRenamed(done.name);
  };
  const joined = new Date(player.at).toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-SG');
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <Avatar seed={player.avatar} className="size-11 flex-none" />
        <p className="min-w-0 flex-1 text-sm">
          <strong className="block truncate text-base">{player.name}</strong>
          {player.admin && <>{t.playerAdmin} · </>}{t.playerSince(joined)}
        </p>
        {draft === null && <button type="button" onClick={() => setDraft(player.name)} className="min-h-11 flex-none px-1 text-sm font-bold underline">{t.playerRename}</button>}
      </div>
      {draft !== null && (
        <form onSubmit={save} className="mt-3 flex flex-col gap-3">
          <input className="field" aria-label={t.name} autoFocus maxLength={NAME_MAX} value={draft} onChange={(e) => setDraft(e.target.value)} />
          {error && <ErrorText error={error} />}
          <div className="grid grid-cols-2 gap-3">
            <button type="button" disabled={busy} onClick={() => { setDraft(null); setError(null); }} className="btn btn-line">{t.cancel}</button>
            <button disabled={busy || !draft.trim()} className="btn btn-gold">{busy ? t.saving : t.signInNameSave}</button>
          </div>
        </form>
      )}
    </li>
  );
}
