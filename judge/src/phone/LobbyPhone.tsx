import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { boardProblem, castText, findBoard, isCustom, robotFits, sheriffRuns, wolfCanGuard, type Text } from '../../shared/boards.ts';
import { SECONDS_MAX, SECONDS_MIN, SECONDS_STEP, timerName } from '../../shared/steps.ts';
import { BENCH_SECONDS, SPEAKING_FROM, WOLF_GUARD, type ClientMessage, type ErrorCode } from '../../shared/protocol.ts';
import { dropTicket } from '../api.ts';
import { GuideButton } from '../BoardGuide.tsx';
import { BoardList } from '../BoardList.tsx';
import { ProblemText } from '../CustomBoard.tsx';
import { isWaiting, Tick, useDone } from '../feedback.tsx';
import { speakingRules, wolfGuardRules } from '../guide-text.ts';
import { HintsButton } from '../HintsButton.tsx';
import { useHints } from '../hints.ts';
import { useLang } from '../i18n.tsx';
import { ShareButton } from '../ShareButton.tsx';
import { ShareRoom, roomLink } from '../ShareRoom.tsx';
import { HowToButton } from '../SiteInfo.tsx';
import { Confirm, ErrorText, PhoneFrame, robotSeat, SeatColumns, Sheet, useNamedSeats } from '../ui.tsx';
import { useSeconds } from '../useSeconds.ts';
import { VoiceIsOn, VoiceSheet, type Voice } from '../voice.tsx';
import { NewPhone } from './NewPhone.tsx';
import { BottomBar } from './BottomBar.tsx';
import { StartStep } from './StartStep.tsx';
import type { PhoneProps } from './types.ts';

type Open = 'share' | 'board' | 'seconds' | 'voice' | 'close' | 'leave' | 'newPhone' | 'robot' | { clear: number; name: string; robot: boolean } | null;

/** The room this host has shared, so that sharing stops glowing. */
const SHARED = 'sharedRoom';
/** The room whose settings this host has opened, so that they stop glowing. */
const SETTINGS_SEEN = 'settingsSeen';

export function LobbyPhone({ room, live, waiting, done, error, send, voice, clockGap }: PhoneProps & { voice: Voice; clockGap: number }) {
  const { lang, t } = useLang();
  const navigate = useNavigate();
  const [open, setOpen] = useState<Open>(null);
  const shut = useCallback(() => setOpen(null), []);
  /** A seat that was tapped but is taken. */
  const [taken, setTaken] = useState<number | null>(null);
  const busy = waiting.length > 0;

  const { me, seats } = room;
  const isHost = me.kind === 'host';
  /** No game starts without the judge's voice, so starting one opens the voice settings first. */
  const needsVoice = isHost && !room.voice && !room.test;
  const sitting = waiting.findLast((m) => m.type === 'sit')?.seat;
  /** Seconds until this player may sit down again, after the host moved them out. */
  const benched = useSeconds(me.benched, clockGap, BENCH_SECONDS);
  const empty = seats.filter((s) => s.name === null).map((s) => s.seat);
  const [settingsSeen, setSettingsSeen] = useState(() => localStorage.getItem(SETTINGS_SEEN) === room.code);
  const [shared, setShared] = useState(() => localStorage.getItem(SHARED) === room.code);
  const share = () => {
    localStorage.setItem(SHARED, room.code);
    setShared(true);
  };
  const openSettings = () => {
    localStorage.setItem(SETTINGS_SEEN, room.code);
    setSettingsSeen(true);
    setOpen('seconds');
  };
  const hints = useHints().on;
  const seatFirst = me.seat === null && empty.length > 0;
  /** The steps before a game, for a host with the tips on. All glow together until they are done. A test room has nobody to share with. */
  const guided = hints && isHost;
  const voiceDone = room.voice || voice.on;
  const shareDone = shared || !empty.length;
  const startNo = room.test ? 3 : 4;
  /** Shows a tap at once, before the server has answered. */
  const poisonNow = waiting.findLast((m) => m.type === 'setWolfGuard')?.rule ?? room.wolfGuard;
  const orderNow = waiting.findLast((m) => m.type === 'setSpeakingFrom')?.rule ?? room.speakingFrom;
  const looks = useNamedSeats(seats, me.seat).map((s) => (s.seat === sitting ? { ...s, tag: t.sitting, mine: true } : benched ? { ...s, dim: true } : { ...s, open: hints && seatFirst && !benched && !sitting && s.tone === 'empty' }));

  const othersSit = seats.some((s) => s.name !== null && s.seat !== me.seat);

  const pick = (n: number) => {
    const { name, robot = false } = seats[n - 1]!;
    setTaken(null);
    if (!live || n === me.seat || benched) return;
    if (name === null || room.test) send({ type: 'sit', seat: n });
    else if (isHost) setOpen({ clear: n, name, robot });
    else setTaken(n);
  };
  const leave = () => {
    send({ type: 'leave' });
    dropTicket('phone', room.code);
    navigate('/');
  };
  const board = findBoard(room.board)!;
  const boardName = board.name[lang];
  const poisonRule = wolfCanGuard(board);
  const orderRule = sheriffRuns(board);
  if (me.claim !== null || (open === 'newPhone' && me.seat === null)) return <NewPhone room={room} live={live} waiting={waiting} done={done} error={error} send={send} onBack={shut} />;
  const note = () => {
    if (taken) return t.seatHasSomeone(taken);
    if (hints && seatFirst) return benched || sitting ? undefined : t.tips.sit;
    const voiceFirst = needsVoice && !empty.length && t.voiceFirst;
    if (guided) return <StartStep no={startNo}>{voiceFirst || t.startSteps.start}</StartStep>;
    if (voiceFirst) return voiceFirst;
    if (isHost) return empty.length || settingsSeen ? undefined : t.settingsFirst(orderRule, poisonRule);
    return hints && me.seat !== null ? t.tips.seated : undefined;
  };
  const quiet = 'btn min-w-[60%] btn-dark';

  return (
    <PhoneFrame
      stormy
      rose
      title={`${t.room} ${room.code}`}
      sub={`${t.password} ${room.password} · ${boardName}`}
      action={
        <>
          {!room.test && <ShareButton label={t.shareLink} text={t.shareText(room.code, room.password, boardName)} url={roomLink(room.code, room.password)} onManual={() => setOpen('share')} onTap={share} hint={guided && !shareDone} />}
          {isHost ? <HomeLink /> : (
            <button type="button" onClick={() => (me.seat === null ? leave() : setOpen('leave'))} disabled={!live} className="min-h-11 px-2 font-bold text-gold">
              {t.leave}
            </button>
          )}
        </>
      }
    >
      <main className="flex flex-1 flex-col gap-4 px-5">
        {guided && !room.test && <StartStep no={3} done={shareDone} className="-mb-2 text-right">{t.startSteps.share}</StartStep>}
        <div>
          <h1 className="text-[26px]">{room.test ? t.testLobby : isHost ? t.invite : benched ? t.benched : me.watching ? t.watchLobby : t.findSeat}</h1>
          {!room.test && <p className="mt-1 text-sm text-soft">{isHost ? (me.seat !== null && othersSit ? t.kickHint : t.inviteSub) : benched ? t.benchedSub(benched) : me.watching ? (empty.length ? t.watchLobbySub : t.watchFullSub) : t.findSeatSub}</p>}
          {isCustom(room.board) && <p className="mt-1 text-sm"><strong>{t.players(seats.length)}{board.cardsEach > 1 && ` · ${t.cardsOf(seats.length * board.cardsEach)}`}{t.colon}</strong>{castText(board, lang)}</p>}
        </div>
        {orderRule && room.speakingFrom !== 'sheriff' && <p className="text-sm"><strong>{t.speakingFrom}{t.colon}</strong>{speakingRules[room.speakingFrom].name[lang]}</p>}
        {poisonRule && room.wolfGuard !== 'blocks' && <p className="text-sm"><strong>{t.wolfGuardShort}{wolfGuardRules[room.wolfGuard].name[lang]}{t.colon}</strong>{wolfGuardRules[room.wolfGuard].text[lang]}</p>}
        <SeatColumns seats={looks} robot={robotSeat(room.seats)} onPick={pick}>
          <span className="text-sm">{t.seated}</span>
          <strong className="text-3xl tabular-nums">
            {t.seatedCount(seats.length - empty.length, seats.length)}
          </strong>
          <span className="text-sm">{empty.length ? t.missing(empty) : t.full}</span>
          {!room.test && <button type="button" className={quiet} onClick={() => { share(); setOpen('share'); }}>{t.qr}</button>}
          {guided && <StartStep no={1} done={voiceDone} className="-mb-1.5">{t.startSteps.voice}</StartStep>}
          {isHost && (
            <button type="button" data-hint={!voiceDone || undefined} className={quiet} onClick={() => setOpen('voice')}>{voice.on ? <VoiceIsOn /> : t.voiceOff}</button>
          )}
          {isHost && !room.test && empty.length > 0 && !seats.some((s) => s.robot) && (
            <button type="button" className={quiet} onClick={() => setOpen('robot')}>{t.addRobot}</button>
          )}
          {me.seat !== null && (
            <button type="button" className="min-h-11 px-3 text-sm font-bold underline" onClick={() => send({ type: 'stand' })}>
              {t.stand}
            </button>
          )}
        </SeatColumns>
        <div className="mt-auto flex flex-col gap-2">
          {guided && <StartStep no={2} done={settingsSeen} className="text-right">{t.startSteps.settings(orderRule, poisonRule)}</StartStep>}
          {isHost && (
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-dark text-[15px]" onClick={() => setOpen('board')}>{t.changeBoard}</button>
              <button type="button" data-glow={!settingsSeen || undefined} className="btn btn-dark text-[15px]" onClick={openSettings}>{t.settings}</button>
            </div>
          )}
          <div className="grid auto-cols-fr grid-flow-col gap-2 text-sm">
            <GuideButton board={room.board} picked={room} className="underline" />
            <HowToButton />
            <HintsButton />
            {!isHost && me.seat === null && !room.test && (
              <button type="button" className="min-h-11 font-bold underline" onClick={() => setOpen('newPhone')}>{t.newPhone}</button>
            )}
            {isHost && (
              <button type="button" className="min-h-11 font-bold underline" onClick={() => setOpen('close')}>
                {t.closeRoom}
              </button>
            )}
          </div>
        </div>
        <BottomBar live={live} waiting={waiting} error={error} note={note()}>
          <button type="button" disabled={!isHost || empty.length > 0 || !live || busy} data-hint={isHost || undefined} className="btn btn-gold" onClick={() => (needsVoice ? setOpen('voice') : send({ type: 'start' }))}>
            {isWaiting(waiting, 'start') ? t.sending : isHost ? t.startGame : empty.length ? t.waitSeats : t.waitHost}
          </button>
        </BottomBar>
      </main>

      {open === 'share' && (
        <Sheet onClose={shut}>
          <ShareRoom code={room.code} password={room.password} board={boardName} />
          <button type="button" className="btn btn-gold" onClick={shut}>{t.close}</button>
        </Sheet>
      )}
      {open === 'board' && (
        <BoardSheet room={room} waiting={waiting} onClose={shut} onPick={(board) => send({ type: 'setBoard', board })} />
      )}
      {open === 'seconds' && (
        <Sheet onClose={shut}>
          <h2 className="text-xl">{t.settings}</h2>
          {orderRule && (
            <RuleChoice title={t.speakingFrom} note={t.speakingNote} rules={speakingRules} order={SPEAKING_FROM} value={orderNow} live={live} onPick={(rule) => send({ type: 'setSpeakingFrom', rule })} />
          )}
          {poisonRule && (
            <RuleChoice title={t.wolfGuard} note={t.wolfGuardNote} rules={wolfGuardRules} order={WOLF_GUARD} value={poisonNow} live={live} onPick={(rule) => send({ type: 'setWolfGuard', rule })} />
          )}
          <p className="text-sm text-muted">{t.secondsHint(SECONDS_MIN, SECONDS_MAX)}</p>
          <div>
            {room.steps.map((id) => (
              <Stepper key={id} name={timerName(id)[lang]} value={room.seconds[id]!} busy={isWaiting(waiting, 'setSeconds')} onChange={(seconds) => send({ type: 'setSeconds', step: id, seconds })} />
            ))}
          </div>
          <SavedLine saving={isWaiting(waiting, 'setSeconds') || isWaiting(waiting, 'setWolfGuard') || isWaiting(waiting, 'setSpeakingFrom')} done={done} error={error} />
          <button type="button" className="btn btn-gold" onClick={shut}>{t.done}</button>
        </Sheet>
      )}
      {open === 'robot' && (
        <Sheet onClose={shut}>
          <h2 className="text-xl">{t.addRobot}</h2>
          <p>{robotFits(board) ? t.robotText : t.robotNoFit}</p>
          {robotFits(board) && (
            <div role="group" aria-label={t.robotSeat} className="grid grid-cols-4 gap-2">
              {empty.map((seat) => <button key={seat} type="button" disabled={!live || busy} className="btn btn-gold px-1" onClick={() => { send({ type: 'addRobot', seat, lang }); shut(); }}>{t.seatNo(seat)}</button>)}
            </div>
          )}
          <button type="button" className="btn btn-line" onClick={shut}>{t.close}</button>
        </Sheet>
      )}
      {open === 'voice' && <VoiceSheet voice={voice} onClose={shut} />}
      {open === 'close' && (
        <Confirm title={t.closeRoom} text={t.closeRoomAsk} yes={t.closeRoom} onNo={shut} onYes={() => { send({ type: 'close' }); shut(); }} />
      )}
      {open === 'leave' && <Confirm title={t.leaveAsk} text={t.leaveAskText} yes={t.leave} no={t.stay} onNo={shut} onYes={leave} />}
      {open !== null && typeof open === 'object' && (
        <Confirm title={open.robot ? t.robotOutAsk : t.clearSeatAsk(open.clear, open.name)} text={open.robot ? t.robotOutText(open.clear) : t.clearSeatText(BENCH_SECONDS)} yes={open.robot ? t.robotOutYes : t.clearSeatYes} busy={busy} onNo={shut} onYes={() => send({ type: 'clearSeat', seat: open.clear })} />
      )}
    </PhoneFrame>
  );
}

/** Picking a role set changes nothing until it is confirmed, because a smaller one makes people stand up. */
function BoardSheet({ room, waiting, onClose, onPick }: { room: PhoneProps['room']; waiting: ClientMessage[]; onClose: () => void; onPick: (board: string) => void }) {
  const { t } = useLang();
  const [board, setBoard] = useState(room.board);
  const [asked, setAsked] = useState(false);
  const busy = isWaiting(waiting, 'setBoard');
  useEffect(() => {
    if (asked && !busy) onClose();
  }, [asked, busy, onClose]);
  const players = findBoard(board)!.players;
  const losing = room.test ? [] : room.seats.filter((s) => s.seat > players && s.name !== null).map((s) => s.seat);
  return (
    <Sheet onClose={onClose}>
      <BoardList value={board} onPick={setBoard} />
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-col gap-2 glass-bar p-5">
        <ProblemText board={board} />
        {room.seats.some((s) => s.robot) && !robotFits(findBoard(board)!) && <p role="status" className="font-bold text-wolf">{t.robotLeaves}</p>}
        {losing.length > 0 && <p role="status" className="font-bold text-wolf">{t.losingSeats(losing)}</p>}
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className="btn btn-line" onClick={onClose}>{t.cancel}</button>
          <button type="button" disabled={asked || board === room.board || !!boardProblem(findBoard(board)!)} className="btn btn-gold" onClick={() => { onPick(board); setAsked(true); }}>{asked ? t.sending : t.useBoard}</button>
        </div>
      </div>
    </Sheet>
  );
}

/** One rule of the room that the host picks, with what the picked one means. */
function RuleChoice<T extends string>({ title, note, rules, order, value, live, onPick }: { title: string; note: string; rules: Record<T, { name: Text; text: Text }>; order: readonly T[]; value: T; live: boolean; onPick: (rule: T) => void }) {
  const { lang } = useLang();
  return (
    <section aria-label={title}>
      <h3 className="font-bold">{title}</h3>
      <p className="pb-2 text-sm text-muted">{note}</p>
      <div className="grid grid-cols-2 gap-2">
        {order.map((rule) => (
          <button key={rule} type="button" aria-pressed={rule === value} disabled={!live} onClick={() => rule !== value && onPick(rule)}
            className={`min-h-11 rounded-lg border-[1.5px] px-1 py-1 text-sm font-bold ${rule === value ? 'border-gold bg-gold text-ink' : 'border-rule bg-white/6'}`}>
            {rules[rule].name[lang]}
          </button>
        ))}
      </div>
      <p className="pt-2 text-sm text-muted">{rules[value].text[lang]}</p>
    </section>
  );
}

function SavedLine({ saving, done, error }: { saving: boolean; done: ClientMessage | null; error: ErrorCode | null }) {
  const { t } = useLang();
  const seconds = useDone(done, 'setSeconds');
  const rule = useDone(done, 'setWolfGuard');
  const order = useDone(done, 'setSpeakingFrom');
  const saved = seconds || rule || order;
  if (error) return <ErrorText error={error} />;
  return <p role="status" className="min-h-6 text-center text-[15px]">{saving ? t.saving : saved && <>{t.saved}<Tick /></>}</p>;
}

function Stepper({ name, value, busy, onChange }: { name: string; value: number; busy: boolean; onChange: (n: number) => void }) {
  const { t } = useLang();
  // Quick taps must add up, so count from the number just asked for until the server has answered.
  const [asked, setAsked] = useState<number | null>(null);
  if (asked !== null && !busy) setAsked(null);
  const shown = asked ?? value;
  const ask = (wanted: number) => {
    const n = Math.min(SECONDS_MAX, Math.max(SECONDS_MIN, wanted));
    setAsked(n);
    if (n !== shown) onChange(n);
  };
  /** What is being typed. It counts once the field is left. */
  const [typed, setTyped] = useState<string | null>(null);
  const settle = () => {
    const n = Number.parseInt(typed ?? '', 10);
    if (!Number.isNaN(n)) ask(n);
    setTyped(null);
  };
  const wrong = typed !== null && typed !== '' && (Number(typed) < SECONDS_MIN || Number(typed) > SECONDS_MAX);
  const button = 'size-11 text-2xl disabled:opacity-30';
  return (
    <div className="flex min-h-13 items-center justify-between border-b border-rule">
      <span>{name}{wrong && <span role="status" className="block text-sm font-bold text-wolf">{t.outOfRange(SECONDS_MIN, SECONDS_MAX)}</span>}</span>
      <span className="flex flex-none items-center">
        <button type="button" aria-label={t.less(name)} disabled={shown <= SECONDS_MIN} onClick={() => ask(shown - SECONDS_STEP)} className={button}>−</button>
        <input
          aria-label={name}
          aria-invalid={wrong}
          inputMode="numeric"
          maxLength={2}
          value={typed ?? shown}
          onFocus={(e) => { setTyped(String(shown)); e.target.select(); }}
          onChange={(e) => setTyped(e.target.value.replace(/\D/g, ''))}
          onBlur={settle}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="h-10 w-12 rounded-lg border-[1.5px] border-rule text-center text-base font-bold tabular-nums"
        />
        <span className="w-6 text-center">{t.secondsUnit}</span>
        <button type="button" aria-label={t.more(name)} disabled={shown >= SECONDS_MAX} onClick={() => ask(shown + SECONDS_STEP)} className={button}>+</button>
      </span>
    </div>
  );
}

export function HomeLink() {
  const { t } = useLang();
  return <Link to="/" className="flex min-h-11 items-center px-2 font-bold text-gold">{t.home}</Link>;
}
