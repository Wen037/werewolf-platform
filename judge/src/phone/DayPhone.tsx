import { useState, type ReactNode } from 'react';
import { mayTakeOver } from '../../shared/fill.ts';
import { stageSeconds } from '../../shared/steps.ts';
import type { DayView, GameView, SkillView } from '../../shared/protocol.ts';
import { GuideButton } from '../BoardGuide.tsx';
import { daySeats } from '../day-seats.ts';
import { dayTexts, type DayStage } from '../day-text.ts';
import { faceOf } from '../Face.tsx';
import { isWaiting, Label, Tick } from '../feedback.tsx';
import { useHints } from '../hints.ts';
import { useLang } from '../i18n.tsx';
import { guessLook, knownTo } from '../known.ts';
import { manualTexts } from '../manual-text.ts';
import { Clock, Confirm, DAY_AROUND, PhoneFrame, robotSeat, SeatColumns, seatSize, Sheet } from '../ui.tsx';
import { useMarks } from '../useMarks.ts';
import { useSeconds } from '../useSeconds.ts';
import { VoteList } from '../VoteList.tsx';
import { EndGame, PeekButton } from './CardsPhone.tsx';
import { TakeOver } from './ManualPhone.tsx';
import { MarkSheet } from './MarkSheet.tsx';
import { PublicRecord } from './PublicRecord.tsx';
import { StatusLine } from './StatusLine.tsx';
import { TalkTimer } from './TalkTimer.tsx';
import type { Mine, PhoneProps } from './types.ts';

/** From here on the player is told that nothing is chosen yet. */
const HURRY_SECONDS = 5;

/** Nothing to choose here, so there is time to mark the others. */
const TALKS = ['campaign', 'speech', 'exilePk', 'plea', 'lastWords'];

/** Some players choose now. Only the seats that this player can choose are bright, and a tap on a bright seat always chooses it. */
const CHOICES = ['exit', 'verdict', 'sheriffVote', 'exileVote', 'rescue', 'revote', 'dusk'];

type Props = PhoneProps & { game: GameView; me: Mine; stage: Exclude<DayStage, { kind: 'over' }>; clockGap: number };

/** Counting down for the skills behind the button in the corner, so it glows too. */
const SKILL_COUNTS = ['lastCall', 'rescue', 'revote', 'dusk'];

/** Stages in which some role may step in. Everyone still in the game gets the same button. */
const SKILL_STAGES = ['signup', 'campaign', 'lastCall', 'sheriffVote', 'direction', 'speech', 'exilePk', 'rescue', 'revote', 'dusk'];

export function DayPhone({ room, live, waiting, error, send, game, me, stage, clockGap }: Props) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const mySeat = room.me.seat!;
  const day = me.day!;
  /** null is "nobody": do not shoot, or tear up the badge. It counts when time is up, so the server has it from the first tap. */
  const drafted = waiting.findLast((m) => m.type === 'choose');
  const draft = drafted ? { skill: drafted.skill, target: drafted.targets[0] ?? null } : day.draft;
  const isHost = room.me.kind === 'host';
  const out = game.seats[mySeat - 1]!.out !== null;
  /** Before nightfall, whoever was exiled today still has a turn. */
  const acts = !out || (stage.kind === 'dusk' && (game.record.some((e) => 'event' in e && e.day === stage.day && e.event.type === 'exiled' && e.event.seat === mySeat)));
  const most = stage.kind in room.seconds ? stageSeconds(stage, room.seconds) : 0;
  const left = useSeconds(game.endsAt, clockGap, most);
  const [sheet, setSheet] = useState<'skill' | 'end' | 'next' | 'withdraw' | 'votes' | 'back' | 'takeOver' | null>(null);
  const { marks, mark } = useMarks(game.at, mySeat);
  const [marking, setMarking] = useState<number | null>(null);
  const busy = waiting.length > 0;
  const hints = useHints().on;
  const can = live && !busy && (game.endsAt === null || left > 0);

  /** A vote is sent with the tap on a seat, and can change until time is up. */
  const ballot = (stage.kind === 'sheriffVote' || stage.kind === 'exileVote') && stage.voters.includes(mySeat) ? stage : null;
  const onWay = waiting.findLast((m) => m.type === 'vote');
  const vote = onWay ? onWay.target : day.vote;
  const canVote = live && left > 0;

  const task = taskNow();
  const pick = task && draft?.skill === task.skill ? draft.target : undefined;
  /** Taps on seats can come faster than the answers to them. */
  const canPick = live && left > 0 && waiting.every((m) => m.type === 'choose');
  const chosen = ballot ? vote : task ? pick : undefined;
  const options = ballot?.candidates ?? task?.seats ?? [];
  const seats = (ballot ? canVote : canPick) ? options : [];
  const choosing = CHOICES.includes(stage.kind);
  /** By day others can look at this phone, so what only this player knows shows while the button is held. */
  const [peeking, setPeeking] = useState(false);
  const secret = peeking ? knownTo(game, mySeat, lang, room.board) : {};
  const looks = daySeats(game, stage, lang, room.board).map((look) => ({ ...look, known: secret[look.seat] ?? look.known })).map((look) => ({
    ...look,
    ...(choosing && look.tone === 'normal' && !options.includes(look.seat) ? { tone: 'dim' as const } : {}),
    face: faceOf(room.seats[look.seat - 1]!, game.seats[look.seat - 1]!),
    ...guessLook(marks[look.seat], look.known, game.seats[look.seat - 1]!.role, lang, room.board),
    mine: look.seat === mySeat,
    open: chosen === undefined && seats.includes(look.seat),
    ...(look.seat === mySeat && me.turned && peeking ? { label: t.turned } : {}),
    ...(chosen === look.seat ? { tone: 'picked' as const, tag: t.picked } : look.seat === mySeat && !look.tag ? { tag: t.you } : {}),
  }));
  const { title } = t.heading(stage);
  /** Somebody may have been turned last night. */
  const turns = stage.kind === 'signup' && !!stage.turns;
  /** An answer that is on its way. */
  const sending = isWaiting(waiting, 'move') || isWaiting(waiting, 'badge') || isWaiting(waiting, 'direction');
  /** Shown on the button itself, before the server has it. */
  const signedUp = waiting.findLast((m) => m.type === 'signup')?.join ?? day.signedUp;
  /** In a test room every seat is the host's own. */
  const leads = isHost || !!room.tester;

  /** Choosing one player, when this player has to. */
  function taskNow(): { skill: string; title?: string; label: string; none: string | null; seats: number[]; confirm: string; go: (target: number | null) => void } | null {
    const [skill] = day.skills;
    if ((stage.kind === 'exit' || stage.kind === 'verdict') && skill) {
      return {
        skill: skill.skill,
        title: t.skills[skill.skill]!.button,
        label: stage.kind === 'exit' ? t.take : t.name,
        none: stage.kind !== 'exit' ? null : skill.skill === 'take' ? t.noTake : t.noShoot,
        seats: skill.seats,
        confirm: t.confirm,
        go: (target) => { send({ type: 'move', skill: skill.skill, targets: target === null ? [] : [target] }); },
      };
    }
    if (stage.kind === 'exit' && day.badge) {
      return { skill: 'badge', title: t.badgeAsk, label: t.badgeTo, none: t.tear, seats: day.badge, confirm: t.confirm, go: (target) => { send({ type: 'badge', target }); } };
    }
    return null;
  }

  const [refused, setRefused] = useState<number | null>(null);
  const choose = (target: number | null) => {
    // Nobody can choose a player who is out, so that tap is for a mark.
    if (target !== null && target !== mySeat && (!choosing || (!task && game.seats[target - 1]!.out))) return setMarking(target);
    if (ballot) {
      if (!canVote) return;
      const allowed = target === null || ballot.candidates.includes(target);
      setRefused(allowed ? null : target);
      if (allowed && target !== vote) send({ type: 'vote', target });
      return;
    }
    if (!canPick || !task) return;
    const ok = target === null || task.seats.includes(target);
    setRefused(ok ? null : target);
    if (ok && target !== pick) send({ type: 'choose', skill: task.skill, targets: target === null ? [] : [target] });
  };
  const note = () => {
    if (!task && !ballot) return undefined;
    if (refused !== null) return common.cannotPick(refused);
    if (!ballot && stage.kind in room.seconds && pick === undefined && left <= HURRY_SECONDS && left > 0) return common.notPickedSoon(left);
    return undefined;
  };
  /** What to do now, for a newcomer. */
  const tip = () => {
    if (task) return pick === undefined ? t.tips.pick : t.tips.sure;
    if (ballot) return vote === undefined ? t.tips.vote : t.tips.voted;
    if (stage.kind === 'lastWords' && stage.seats.includes(mySeat)) return t.tips.myWords;
    if (leads && game.next) return t.tips.talk;
    if (stage.kind === 'news') return stage.dawn ? t.tips.news : undefined;
    if (stage.kind === 'exit') return undefined;
    if (out) return t.tips.out;
    if (stage.kind === 'signup') return signedUp === undefined ? t.tips.signup : t.tips.signedUp;
    if (stage.kind === 'direction') return stage.sheriff === mySeat ? t.tips.direction : t.tips.orderWait;
    if (stage.kind === 'lastCall' && stage.candidates.includes(mySeat)) return t.tips.withdraw;
    if (stage.kind === 'sheriffVote' && stage.round === 1) return t.tips.ranNoVote;
    // The same for everyone, so that it tells nobody who has a skill.
    return ['campaign', 'speech', 'exilePk'].includes(stage.kind) ? t.tips.skill : undefined;
  };

  return (
    <PhoneFrame rose title={t.day(stage.day)} sub={`${common.seatNo(mySeat)} ${room.me.name}`} action={
      <>
        {acts && SKILL_STAGES.includes(stage.kind) && <button type="button" data-glow={(can && SKILL_COUNTS.includes(stage.kind)) || undefined} onClick={() => setSheet('skill')} className="btn-line min-h-11 rounded-lg px-2.5 text-sm font-bold">{t.skill}</button>}
        <TalkTimer at={game.at} />
        <PeekButton me={me} out={!!game.seats[mySeat - 1]!.out} seat={mySeat} seats={room.seats.length} board={room.board} turns={turns} nights={!me.neighbour || stage.day > 1} onHeld={setPeeking} />
      </>
    }>
      <main className="over-rose flex flex-1 flex-col gap-2 px-5 [&_button]:[text-shadow:none]" style={seatSize(room.seats.length, DAY_AROUND)}>
        <div className={`flex min-h-11 flex-none items-center justify-between gap-3 ${peeking ? 'invisible' : ''}`}>
          <h1 className="min-w-0 text-[26px] max-[379px]:text-[22px]">{stage.kind === 'exit' && stage.asks ? title : task?.title ?? title}</h1>
          {leads && (game.back || (!task && game.next)) && (
            <div className="flex flex-none gap-2">
              {game.back && <button type="button" disabled={!live || busy} onClick={() => setSheet('back')} className="btn-line min-h-11 rounded-xl px-2.5 text-sm font-bold whitespace-nowrap">{t.back}</button>}
              {!task && game.next && <button type="button" disabled={!live || busy} data-glow onClick={() => setSheet('next')} className="btn-gold min-h-11 flex-none rounded-xl px-4 text-[15px] font-bold whitespace-nowrap">{t.nextStage}</button>}
            </div>
          )}
        </div>
        <div className={peeking ? 'invisible' : ''}><StatusLine live={live} waiting={waiting} error={error} note={note() ?? (hints ? tip() : undefined)} /></div>
        <SeatColumns seats={looks} robot={robotSeat(room.seats)} onPick={choose} foot={foot()} bare={peeking}>
          <PublicRecord game={game} dayFirst={!!me.neighbour} day={stage.day} me={mySeat} fresh={stage.kind === 'news' ? stage.events.length : 0} />
          {most > 0 && <Clock left={left} most={most} />}
          {/* The same on every phone. The answer only shows while the button is held. */}
          {turns && <span className="text-[13px] leading-snug text-balance">{t.turnedLook}</span>}
          {task ? (
            <>
              <span className="text-sm">{task.label}</span>
              <strong className="text-2xl leading-tight">{pick === undefined ? common.notPicked : pick === null ? task.none : common.seatNo(pick)}</strong>
              {task.none && <Choice glow={canPick && pick === undefined} on={pick === null} onClick={() => choose(null)}>{task.none}</Choice>}
            </>
          ) : middle()}
          {TALKS.includes(stage.kind) && <span className="text-sm">{t.markHint}</span>}
        </SeatColumns>
        <div className="flex-1" />
        {/* Stays at the bottom, because a big table pushes it off a small screen. */}
        <div className={`sticky bottom-0 z-5 -mx-5 flex flex-wrap justify-center gap-x-6 bg-night/90 px-5 pb-3 whitespace-nowrap max-[379px]:gap-x-4 ${peeking ? 'invisible' : ''}`}>
          {game.votes.length > 0 && <button type="button" className="min-h-11 text-sm font-bold underline" onClick={() => setSheet('votes')}>{t.voteRecord}</button>}
          <GuideButton board={room.board} picked={room} className="text-sm underline" />
          {isHost && <button type="button" className="min-h-11 text-sm font-bold underline" onClick={() => setSheet('end')}>{common.endGame}</button>}
          {isHost && mayTakeOver(stage, game.record, !!me.neighbour && stage.day === 1) && <button type="button" className="min-h-11 text-sm font-bold underline" onClick={() => setSheet('takeOver')}>{manualTexts[lang].takeOver}</button>}
        </div>
      </main>
      {marking !== null && <MarkSheet seat={marking} board={room.board} mark={marks[marking]} onMark={(role) => mark(marking, role)} onClose={() => setMarking(null)} />}
      {sheet === 'skill' && (
        <SkillSheet skills={day.skills} day={day} calm={!!game.calm} onClose={() => setSheet(null)} onUse={(k, target) => { send({ type: 'move', skill: k.skill, targets: target === null ? [] : [target] }); setSheet(null); }} />
      )}
      {sheet === 'votes' && (
        <Sheet onClose={() => setSheet(null)}>
          <h2 className="text-xl">{t.voteRecord}</h2>
          {game.votes.toReversed().map((v, i) => (
            <section key={i} className="border-t border-rule pt-2">
              <h3 className="font-bold">{t.voteTitle(v)}</h3>
              <VoteList note={v} me={mySeat} />
            </section>
          ))}
          <button type="button" onClick={() => setSheet(null)} className="btn btn-line">{common.close}</button>
        </Sheet>
      )}
      {sheet === 'end' && <EndGame busy={busy} onNo={() => setSheet(null)} send={send} />}
      {sheet === 'takeOver' && <TakeOver busy={busy} onNo={() => setSheet(null)} send={send} />}
      {sheet === 'next' && game.next && <Confirm title={t.nextAsk} text={t.nextIs(game.next)} busy={busy} onNo={() => setSheet(null)} onYes={() => send({ type: 'next' })} />}
      {sheet === 'back' && game.back && <Confirm title={t.backAsk(game.back)} text={t.backText} yes={t.back} busy={busy} onNo={() => setSheet(null)} onYes={() => send({ type: 'goBack' })} />}
      {sheet === 'withdraw' && <Confirm title={t.withdrawAsk} text={t.withdrawAskText} yes={t.withdraw} busy={busy} onNo={() => setSheet(null)} onYes={() => send({ type: 'withdraw' })} />}
    </PhoneFrame>
  );

  /** The button that sends a choice, then what became of it. Nobody else has anything here. */
  function foot() {
    if (task) {
      return (
        <button type="button" disabled={!can || pick === undefined} data-on={busy || undefined} data-ready={(can && pick !== undefined && !busy) || undefined} onClick={() => task.go(pick!)} className="btn-seat btn-small btn-gold"><Label sending={busy}>{task.confirm}</Label></button>
      );
    }
    return sending && <button type="button" disabled data-on className="btn-seat btn-small btn-gold">{common.sending}</button>;
  }

  function middle() {
    switch (stage.kind) {
      case 'signup':
        if (out) return null;
        return (
          <>
            <span className="text-sm">{t.runAsk}</span>
            <Choice glow={can && signedUp === undefined} on={signedUp === true} onClick={() => can && send({ type: 'signup', join: true })}>{t.run}</Choice>
            <Choice glow={can && signedUp === undefined} on={signedUp === false} onClick={() => can && send({ type: 'signup', join: false })}>{t.notRun}</Choice>
          </>
        );
      case 'campaign':
      case 'speech':
        return stage.kind === 'campaign' && stage.candidates.includes(mySeat) && <Choice on={false} onClick={() => can && setSheet('withdraw')}>{t.withdraw}</Choice>;
      case 'lastCall':
        return stage.candidates.includes(mySeat) ? <Choice glow={can} on={false} onClick={() => can && setSheet('withdraw')}>{t.withdraw}</Choice> : <span>{t.wait}</span>;
      case 'sheriffVote':
      case 'exileVote':
        if (!ballot) return <span>{t.cannotVote}</span>;
        return (
          <>
            <strong role="status" className="text-2xl leading-tight">{vote === undefined ? common.notPicked : onWay ? common.sending : t.youVoted(vote)}</strong>
            {vote !== null && canVote && <Choice glow={vote === undefined} on={false} onClick={() => choose(null)}>{vote === undefined ? t.abstain : common.cancel}</Choice>}
          </>
        );
      case 'direction':
        if (stage.sheriff !== mySeat) return <span>{t.wait}</span>;
        return (
          <>
            <Choice glow={can} on={false} onClick={() => can && send({ type: 'direction', clockwise: true })}>{t.firstWay(true, stage.first.clockwise, stage.dead)}</Choice>
            <Choice glow={can} on={false} onClick={() => can && send({ type: 'direction', clockwise: false })}>{t.firstWay(false, stage.first.counter, stage.dead)}</Choice>
          </>
        );
      case 'exit':
        // Everyone who has just left gets the button, with a skill or without.
        if (!day.blocked && !day.asked) return <span>{t.wait}</span>;
        return (
          <>
            {day.blocked && <span className="text-balance">{t.blocked(day.blocked)}</span>}
            {day.asked && <Choice glow={can} on={false} onClick={() => can && setSheet('skill')}>{t.skill}</Choice>}
          </>
        );
      case 'rescue':
      case 'revote':
      case 'dusk':
        // The same for everyone who may still have a skill.
        return acts ? <Choice glow={can} on={false} onClick={() => can && setSheet('skill')}>{t.skill}</Choice> : <span>{t.wait}</span>;
      case 'news':
      case 'plea':
        return null;
      default:
        return <span>{t.wait}</span>;
    }
  }
}

function Choice({ on, glow, onClick, children }: { on: boolean; /** Can be tapped now, and nothing is chosen yet. */ glow?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} data-glow={glow || undefined} onClick={onClick} className={`btn btn-small ${on ? 'btn-gold' : 'btn-dark'}`}>{children}{on && <Tick />}</button>;
}

function SkillSheet({ skills, day, calm, onClose, onUse }: { skills: SkillView[]; day: DayView; calm: boolean; onClose: () => void; onUse: (k: SkillView, target: number | null) => void }) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const [target, setTarget] = useState<number | null>(null);
  return (
    <Sheet onClose={onClose}>
      {/* The same on every phone, so that it does not tell who is a wolf. */}
      {calm && <p>{t.calm}</p>}
      {day.ward !== undefined && <p>{t.warding(day.ward)}</p>}
      {day.knives && <p>{t.knifed(day.knives)}</p>}
      {day.revived !== undefined && <p>{t.revived(day.revived)}</p>}
      {!skills.length && <><h2 className="text-xl">{t.skillNone}</h2><p>{t.skillNoneText}</p></>}
      {skills.map((k) => (
        <section key={k.skill} className="flex flex-col gap-3">
          <h2 className="text-xl">{t.skills[k.skill]!.button}</h2>
          <p>{t.skills[k.skill]!.text}</p>
          {k.pick > 0 && (
            <div className="grid grid-cols-6 gap-2">
              {k.seats.map((x) => (
                <button key={x} type="button" aria-label={common.seatNo(x)} aria-pressed={target === x} onClick={() => setTarget(x)} className={`min-h-11 rounded-lg border-[1.5px] font-bold tabular-nums ${target === x ? 'border-gold bg-gold text-ink' : 'border-rule bg-white/6'}`}>{x}</button>
              ))}
            </div>
          )}
          <button type="button" disabled={k.pick > 0 && target === null} onClick={() => onUse(k, k.pick ? target : null)} className="btn btn-red disabled:opacity-50">{t.skills[k.skill]!.button}</button>
        </section>
      ))}
      <button type="button" onClick={onClose} className="btn btn-line">{common.close}</button>
    </Sheet>
  );
}
