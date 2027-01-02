import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import type { MyAccount, Ticket } from '../../shared/protocol.ts';
import { dropTicket, fetchMe, joinRoom, loadProfile, loadTicket, saveProfile, saveTicket, type Failure } from '../api.ts';
import { Toast, useDone } from '../feedback.tsx';
import { useHints } from '../hints.ts';
import { useLang } from '../i18n.tsx';
import { Lightning } from '../Lightning.tsx';
import { Fireflies } from '../Fireflies.tsx';
import { ProfileField } from '../ProfileField.tsx';
import { CardsPhone } from '../phone/CardsPhone.tsx';
import { DayPhone } from '../phone/DayPhone.tsx';
import { HomeLink, LobbyPhone } from '../phone/LobbyPhone.tsx';
import { ManualPhone } from '../phone/ManualPhone.tsx';
import { OverPhone } from '../phone/OverPhone.tsx';
import { NightPhone } from '../phone/NightPhone.tsx';
import { ClaimSheet } from '../phone/NewPhone.tsx';
import { TestBar } from '../phone/TestBar.tsx';
import type { PhoneProps } from '../phone/types.ts';
import { PowerSaver } from '../power.tsx';
import { ErrorText, Loading, Notice, PhoneFrame, TitleNote } from '../ui.tsx';
import { WaitingPhone } from '../phone/WaitingPhone.tsx';
import { WatchPhone } from '../phone/WatchPhone.tsx';
import { reviewTexts } from '../review-text.ts';
import { useRoom } from '../useRoom.ts';
import { useWakeLock } from '../useWakeLock.ts';
import { useSoundNote } from '../SoundNote.tsx';
import { RestoreVoice, useVoice, type Voice } from '../voice.tsx';

export function RoomPage() {
  const code = useParams().code!;
  const [ticket, setTicket] = useState(() => {
    const saved = loadTicket('phone');
    return saved?.code === code ? saved : null;
  });
  if (!ticket) return <JoinForm code={code} onJoined={setTicket} />;
  return <Phone key={ticket.token} ticket={ticket} onSignedOut={() => setTicket(null)} />;
}

function JoinForm({ code, onJoined }: { code: string; onJoined: (ticket: Ticket) => void }) {
  const { lang, t } = useLang();
  const { hash } = useLocation();
  const hints = useHints().on;
  const [password, setPassword] = useState(/^#\d{3}$/.test(hash) ? hash.slice(1) : '');
  const [profile, setProfile] = useState(loadProfile);
  const [error, setError] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  const [me, setMe] = useState<MyAccount | null>(null);
  const touched = useRef(false);
  useEffect(() => {
    // People who are signed in sit down with their own name and picture.
    void fetchMe().then((found) => {
      setMe(found?.account ?? null);
      if (found?.account && !touched.current) setProfile(found.account);
    });
  }, []);
  const name = me?.named ? me.name : profile.name;
  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result = await joinRoom(code, password, name, profile.avatar, lang);
    setBusy(false);
    if ('error' in result) return setError(result.error);
    saveProfile({ ...profile, name });
    saveTicket('phone', result.ticket);
    onJoined(result.ticket);
  };

  return (
    <PhoneFrame title={`${t.room} ${code}`} action={<HomeLink />}>
      <form onSubmit={join} className="m-5 flex flex-col gap-4 frost p-5">
        <h1 className="text-2xl">{t.join}</h1>
        <ProfileField optional value={profile} me={me?.named ? me : null} onChange={(p) => { touched.current = true; setProfile(p); }} />
        <label className="block text-sm font-bold">
          {t.password}
          <input
            className="field mt-1 font-normal tabular-nums"
            aria-invalid={error === 'wrongPassword'}
            inputMode="numeric"
            autoComplete="off"
            placeholder={t.passwordHint}
            value={password}
            onChange={(e) => { setPassword(e.target.value.replace(/\D/g, '').slice(0, 3)); setError(null); }}
          />
        </label>
        <button disabled={busy || password.length !== 3} data-hint className="btn btn-gold">
          {busy ? t.joining : t.join}
        </button>
        {hints && !error && password.length !== 3 && <p className="text-center text-[15px]">{t.tips.password}</p>}
        <ErrorText error={error} />
        {error === 'noRoom' && <Link to="/" className="btn btn-line flex items-center justify-center">{t.fixCode}</Link>}
      </form>
    </PhoneFrame>
  );
}

function Phone({ ticket, onSignedOut }: { ticket: Ticket; onSignedOut: () => void }) {
  const { lang, t } = useLang();
  const { room, status, error, waiting, done, clockGap, muted, send } = useRoom(ticket);
  const forget = () => dropTicket('phone', ticket.code);
  const live = status === 'live';
  const voice = useVoice(ticket.code, room?.board ?? '', room?.game, live, clockGap, muted, send);
  useWakeLock(!!room?.game && room.game.stage.kind !== 'manual');

  if (status === 'closed') {
    return (
      <Notice text={t.closed}>
        <Link to={room?.test ? '/test' : '/new'} onClick={forget} className="btn btn-gold flex items-center">{t.openAgain}</Link>
        {room?.game?.review && <Link to={`/g/${room.game.review}`} onClick={forget} className="btn btn-line flex items-center">{reviewTexts[lang].open}</Link>}
        <Link to="/" onClick={forget} className="flex min-h-11 items-center px-2 font-bold underline">{t.home}</Link>
      </Notice>
    );
  }
  if (status === 'signedOut') {
    return (
      <Notice text={t.errors.signedOut}>
        <button type="button" className="btn btn-gold" onClick={() => { dropTicket('phone', ticket.code); onSignedOut(); }}>
          {t.join}
        </button>
      </Notice>
    );
  }
  if (!room) return <Loading />;

  return (
    <>
      {room.test && <TestBar room={room} live={live} send={send} />}
      <Stage room={room} live={live} waiting={waiting} done={done} error={error} send={send} voice={voice} clockGap={clockGap} />
    </>
  );
}

function Stage({ voice, clockGap, ...phone }: PhoneProps & { voice: Voice; clockGap: number }) {
  const { t } = useLang();
  const { room } = phone;
  const { game } = room;
  const flash = game?.stage.kind === 'over' || (game?.stage.kind === 'news' && game.stage.events.some((e) => e.type === 'exiled'));
  const night = game?.stage.kind === 'night';
  // A spectator cannot be the voice, unless it is the host. While the night waits for the voice, everybody may look.
  const canSound = !!game && game.stage.kind !== 'over' && game.stage.kind !== 'manual' && (room.me.seat !== null || room.me.kind === 'host');
  const sound = useSoundNote(voice, { elsewhere: room.voice, exposed: night && game.endsAt !== null });
  const page = () => {
    if (!game) return <LobbyPhone {...phone} voice={voice} clockGap={clockGap} />;
    if (!game.me && !room.test) return <WatchPhone {...phone} game={game} clockGap={clockGap} />;
    if (!game.me) return <Notice text={t.gameOnTitle}><HomeLink /></Notice>;
    if (game.stage.kind === 'cards') return <CardsPhone key={room.me.seat} {...phone} game={game} me={game.me} />;
    const { stage, me } = game;
    if (stage.kind === 'night' && game.endsAt === null) return <WaitingPhone {...phone} night={stage.night} onVoice={voice.turnOn} />;
    if (stage.kind === 'night') return <NightPhone key={JSON.stringify([stage, room.me.seat])} {...phone} game={game} stage={stage} turn={me.turn} clockGap={clockGap} />;
    if (stage.kind === 'over') return <OverPhone {...phone} stage={stage} review={game.review} fill={game.fill} />;
    if (stage.kind === 'manual') return <ManualPhone {...phone} game={game} day={stage.day} />;
    // Endings by day open a fresh page, so a choice never carries over into the next stage.
    return <DayPhone key={`${game.at} ${room.me.seat}`} {...phone} game={game} me={me} stage={stage} clockGap={clockGap} />;
  };
  const answered = useDone(phone.done, 'answerClaim');
  return (
    <>
      <TitleNote value={canSound && sound.note}>{page()}</TitleNote>
      {canSound && sound.question}
      {flash && <Lightning once />}
      <Toast text={answered && phone.done?.type === 'answerClaim' ? (phone.done.ok ? t.claimAgreed : t.claimRefused) : null} />
      {voice.lost && !room.voice && game?.stage.kind !== 'manual' && <RestoreVoice voice={voice} />}
      {room.claims.map((c) => <ClaimSheet key={c.id} claim={c} {...phone} />)}
      <Fireflies key={String(night)} dim={night} />
      <PowerSaver game={game} live={phone.live} />
    </>
  );
}
