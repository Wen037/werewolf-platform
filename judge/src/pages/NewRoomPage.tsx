import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { boards } from '../../shared/boards.ts';
import { createRoom, savedName, saveName, saveTicket, type Failure } from '../api.ts';
import { BoardList } from '../BoardList.tsx';
import { useLang } from '../i18n.tsx';
import { NameField } from '../NameField.tsx';
import { ErrorText, PhoneFrame } from '../ui.tsx';

export function NewRoomPage({ test = false }: { test?: boolean }) {
  const { t } = useLang();
  const navigate = useNavigate();
  const [board, setBoard] = useState(boards[0]!.id);
  const [name, setName] = useState(savedName);
  const [error, setError] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const result = await createRoom(board, name, test);
    setBusy(false);
    if ('error' in result) return setError(result.error);
    saveName(name);
    saveTicket('phone', result.ticket);
    navigate(`/r/${result.ticket.code}`, { replace: true });
  };

  return (
    <PhoneFrame title={test ? t.testMode : t.create} action={<Link to="/" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.back}</Link>}>
      <h1 className="px-5 pt-2 pb-4 text-[32px]">{t.setup}</h1>
      {test && <p className="px-5 pb-4 text-soft">{t.testIntro}</p>}
      <form onSubmit={open} className="flex flex-1 flex-col rounded-t-2xl bg-panel text-ink">
        <div className="flex-1 px-5 pt-2">
          <BoardList value={board} onPick={setBoard} />
        </div>
        <div className="sticky bottom-0 flex flex-col gap-3 border-t-[1.5px] border-ink bg-panel px-5 pt-3 pb-5">
          <NameField value={name} onChange={setName} />
          {error && <ErrorText error={error} />}
          <button disabled={busy || !name.trim()} className="btn btn-gold">
            {test ? t.testOpen : t.open}
          </button>
        </div>
      </form>
    </PhoneFrame>
  );
}
