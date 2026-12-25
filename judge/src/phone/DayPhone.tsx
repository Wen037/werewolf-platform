import { useState, type ReactNode } from 'react';
import { stageSeconds } from '../../shared/steps.ts';
import type { GameView, SkillView } from '../../shared/protocol.ts';
import { daySeats } from '../day-seats.ts';
import { dayTexts, type DayStage } from '../day-text.ts';
import { faceOf } from '../Face.tsx';
import { isWaiting, Label, Tick } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { guessLook, knownTo } from '../known.ts';
import { Clock, Confirm, DAY_AROUND, PhoneFrame, robotSeat, SeatColumns, seatSize, Sheet } from '../ui.tsx';
import { useMarks } from '../useMarks.ts';
import { useSeconds } from '../useSeconds.ts';
import { skillLine } from '../review-text.ts';
import { VoteList } from '../VoteList.tsx';
import { EndGame, PeekButton } from './CardsPhone.tsx';
import { MarkSheet } from './MarkSheet.tsx';
import { PublicRecord } from './PublicRecord.tsx';
import { StatusLine } from './StatusLine.tsx';
import { TalkTimer } from './TalkTimer.tsx';
import type { Mine, PhoneProps } from './types.ts';

/** From here on the player is told that nothing counts yet. */
const HURRY_SECONDS = 5;

/** Nothing to choose here, so there is time to mark the others. */
const TALKS = ['campaign', 'speech', 'exilePk', 'lastWords'];

type Props = PhoneProps & { game: GameView; me: Mine; stage: Exclude<DayStage, { kind: 'over' }>; clockGap: number };

/** Stages in which some role may step in. Everyone still in the game gets the same button. */
const SKILL_STAGES = ['signup', 'campaign', 'lastCall', 'sheriffVote', 'direction', 'speech', 'exilePk'];

export function DayPhone({ room, live, waiting, error, send, game, me, stage, clockGap }: Props) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const mySeat = room.me.seat!;
  const day = me.day!;
  const isHost = room.me.kind === 'host';
  const out = game.seats[mySeat - 1]!.out !== null;
  const most = stage.kind in room.seconds ? stageSeconds(stage, room.seconds) : 0;
  const left = useSeconds(game.endsAt, clockGap, most);
  /** null is "nobody": abstain, do not shoot, or tear up the badge. */
  const [pick, setPick] = useState<number | null | undefined>(undefined);
  const [sheet, setSheet] = useState<'skill' | 'end' | 'next' | 'withdraw' | 'words' | 'votes' | null>(null);
  const { marks, mark } = useMarks(game.at, mySeat);
  const [marking, setMarking] = useState<number | null>(null);
  const busy = waiting.length > 0;
  const can = live && !busy && (game.endsAt === null || left > 0);

  /** A vote is sent with the tap on a seat, and can change until time is up. */
  const ballot = (stage.kind === 'sheriffVote' || stage.kind === 'exileVote') && stage.voters.includes(mySeat) ? stage : null;
  const onWay = waiting.findLast((m) => m.type === 'vote');
  const vote = onWay ? onWay.target : day.vote;
  const canVote = live && left > 0;

  const task = taskNow();
  const chosen = ballot ? vote : task ? pick : undefined;
  const seats = ballot && canVote ? ballot.candidates : task && can ? task.seats : [];
  /** By day others can look at this phone, so what only this player knows shows while the button is held. */
  const [peeking, setPeeking] = useState(false);
  const secret = peeking ? knownTo(game, mySeat, lang) : {};
  const looks = daySeats(game, stage, lang).map((look) => ({ ...look, known: secret[look.seat] ?? look.known })).map((look) => ({
    ...look,
    face: faceOf(room.seats[look.seat - 1]!, game.seats[look.seat - 1]!),
    // A role that everyone was shown needs no guess.
    ...(game.seats[look.seat - 1]!.role ? {} : guessLook(marks[look.seat], look.known, lang)),
    mine: look.seat === mySeat,
    open: chosen === undefined && seats.includes(look.seat),
    ...(look.seat === mySeat && me.turned && peeking ? { label: t.turned } : {}),
    ...(chosen === look.seat ? { tone: 'picked' as const, tag: t.picked } : look.seat === mySeat && !look.tag ? { tag: t.you } : {}),
  }));
  const { title } = t.heading(stage);
  /** An answer that is on its way. */
  const sending = isWaiting(waiting, 'move') || isWaiting(waiting, 'badge') || isWaiting(waiting, 'direction') || isWaiting(waiting, 'endWords');
  /** Shown on the button itself, before the server has it. */
  const signedUp = waiting.findLast((m) => m.type === 'signup')?.join ?? day.signedUp;
  /** In a test room every seat is the host's own. */
  const leads = isHost || !!room.tester;

  /** Choosing one player, when this player has to. */
  function taskNow(): { title?: string; label: string; none: string | null; seats: number[]; confirm: string; go: (target: number | null) => void } | null {
    const [skill] = day.skills;
    if ((stage.kind === 'exit' || stage.kind === 'verdict') && skill) {
      return {
        title: t.skills[skill.skill]!.button,
        label: stage.kind === 'exit' ? t.take : t.name,
        none: stage.kind === 'exit' ? t.noShoot : null,
        seats: skill.seats,
        confirm: t.confirm,
        go: (target) => { send({ type: 'move', skill: skill.skill, targets: target === null ? [] : [target] }); setPick(undefined); },
      };
    }
    if (stage.kind === 'exit' && day.badge) {
      return { title: t.badgeAsk, label: t.badgeTo, none: t.tear, seats: day.badge, confirm: t.confirm, go: (target) => { send({ type: 'badge', target }); setPick(undefined); } };
    }
    return null;
  }

  const [refused, setRefused] = useState<number | null>(null);
  const choose = (target: number | null) => {
    // Nobody can choose a player who is out, so that tap is for a mark.
    if (target !== null && target !== mySeat && (!(task || ballot) || game.seats[target - 1]!.out)) return setMarking(target);
    if (ballot) {
      if (!canVote) return;
      const allowed = target === null || ballot.candidates.includes(target);
      setRefused(allowed ? null : target);
      if (allowed && target !== vote) send({ type: 'vote', target });
      return;
    }
    if (!can || !task) return;
    const ok = target === null || task.seats.includes(target);
    setRefused(ok ? null : target);
    if (ok) setPick(target);
  };
  const note = () => {
    if (!task && !ballot) return undefined;
    if (refused !== null) return common.cannotPick(refused);
    if (!ballot && stage.kind in room.seconds && left <= HURRY_SECONDS && (left > 0 || pick !== undefined)) return common.notSentSoon(left);
    return undefined;
  };

  return (
    <PhoneFrame rose title={t.day(stage.day)} sub={`${common.seatNo(mySeat)} ${room.me.name}`} action={
      <>
        {!out && SKILL_STAGES.includes(stage.kind) && <button type="button" onClick={() => setSheet('skill')} className="btn-line min-h-11 rounded-lg px-2.5 text-sm font-bold">{t.skill}</button>}
        <TalkTimer at={game.at} />
        <PeekButton me={me} seat={mySeat} seats={room.seats.length} board={room.board} onHeld={setPeeking} />
      </>
    }>
      <main className="over-rose flex flex-1 flex-col gap-2 px-5 [&_button]:[text-shadow:none]" style={seatSize(room.seats.length, DAY_AROUND)}>
        <div className={`flex min-h-11 flex-none items-center justify-between gap-3 ${peeking ? 'invisible' : ''}`}>
          <h1 className="min-w-0 text-[26px]">{stage.kind === 'exit' && stage.asks ? title : task?.title ?? title}</h1>
          {!task && leads && game.next && <button type="button" disabled={!live || busy} onClick={() => setSheet('next')} className="btn-gold min-h-11 flex-none rounded-xl px-4 text-[15px] font-bold whitespace-nowrap">{t.nextStage}</button>}
        </div>
        <StatusLine live={live} waiting={waiting} error={error} note={note()} />
        <SeatColumns seats={looks} robot={robotSeat(room.seats)} onPick={choose} foot={foot()}>
          <PublicRecord game={game} day={stage.day} me={mySeat} fresh={stage.kind === 'news' ? stage.events.length : 0} />
          {most > 0 && <Clock left={left} most={most} />}
          {task ? (
            <>
              <span className="text-sm">{task.label}</span>
              <strong className="text-2xl leading-tight">{pick === undefined ? common.notPicked : pick === null ? task.none : common.seatNo(pick)}</strong>
              {task.none && <Choice on={pick === null} onClick={() => choose(null)}>{task.none}</Choice>}
            </>
          ) : middle()}
          {TALKS.includes(stage.kind) && <span className="text-sm">{t.markHint}</span>}
        </SeatColumns>
        <div className="flex-1" />
        <div className={`mb-3 flex justify-center gap-6 ${peeking ? 'invisible' : ''}`}>
          {game.votes.length > 0 && <button type="button" className="min-h-11 text-sm font-bold underline" onClick={() => setSheet('votes')}>{t.voteRecord}</button>}
          {isHost && <button type="button" className="min-h-11 text-sm font-bold underline" onClick={() => setSheet('end')}>{common.endGame}</button>}
        </div>
      </main>
      {marking !== null && <MarkSheet seat={marking} board={room.board} mark={marks[marking]} onMark={(role) => mark(marking, role)} onClose={() => setMarking(null)} />}
      {sheet === 'skill' && (
        <SkillSheet skills={day.skills} onClose={() => setSheet(null)} onUse={(k, target) => { send({ type: 'move', skill: k.skill, targets: target === null ? [] : [target] }); setSheet(null); }} />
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
      {sheet === 'next' && game.next && <Confirm title={t.nextAsk} text={t.nextIs(game.next)} busy={busy} onNo={() => setSheet(null)} onYes={() => send({ type: 'next' })} />}
      {sheet === 'words' && <Confirm title={t.wordsAsk} text={t.wordsAskText} yes={t.wordsEnd} busy={busy} onNo={() => setSheet(null)} onYes={() => { send({ type: 'endWords' }); setSheet(null); }} />}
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
      case 'turnCheck':
        return (
          <div role="status" className="flex flex-col gap-1 text-[13px] leading-snug">
            {/* Small on purpose, so that nobody reads it in passing. */}
            {me.drawn.map((d, i) => <span key={i}>{t.drawn(skillLine(d, lang))}</span>)}
            {stage.turns !== false && <span className={me.turned ? 'text-[#ff8ba3]' : ''}>{me.turned ? t.turnedYes : t.turnedNo}</span>}
            {stage.turns === false && !me.drawn.length && <span>{t.wait}</span>}
          </div>
        );
      case 'signup':
        if (out) return null;
        return (
          <>
            <span className="text-sm">{t.runAsk}</span>
            <Choice on={signedUp === true} onClick={() => can && send({ type: 'signup', join: true })}>{t.run}</Choice>
            <Choice on={signedUp === false} onClick={() => can && send({ type: 'signup', join: false })}>{t.notRun}</Choice>
          </>
        );
      case 'campaign':
      case 'speech':
        return stage.kind === 'campaign' && stage.candidates.includes(mySeat) && <Choice on={false} onClick={() => can && setSheet('withdraw')}>{t.withdraw}</Choice>;
      case 'lastCall':
        return stage.candidates.includes(mySeat) ? <Choice on={false} onClick={() => can && setSheet('withdraw')}>{t.withdraw}</Choice> : <span>{t.wait}</span>;
      case 'sheriffVote':
      case 'exileVote':
        if (!ballot) return <span>{t.cannotVote}</span>;
        return (
          <>
            <strong role="status" className="text-2xl leading-tight">{vote === undefined ? common.notPicked : onWay ? common.sending : t.youVoted(vote)}</strong>
            {vote !== null && canVote && <Choice on={false} onClick={() => choose(null)}>{vote === undefined ? t.abstain : common.cancel}</Choice>}
          </>
        );
      case 'direction':
        if (stage.sheriff !== mySeat) return <span>{t.wait}</span>;
        return (
          <>
            <Choice on={false} onClick={() => can && send({ type: 'direction', clockwise: true })}>{t.firstWay(true, stage.first.clockwise)}</Choice>
            <Choice on={false} onClick={() => can && send({ type: 'direction', clockwise: false })}>{t.firstWay(false, stage.first.counter)}</Choice>
          </>
        );
      case 'exit':
        if (!day.blocked) return <span>{t.wait}</span>;
        return (
          <>
            <span className="text-sm">{t.blockedTitle}</span>
            <span className="text-sm">{[...new Set(day.blocked.map((cause) => t.blocked[cause] ?? t.blockedOther))].join(common.list)}</span>
          </>
        );
      case 'lastWords':
        return stage.seats.includes(mySeat) ? <Choice on={false} onClick={() => can && setSheet('words')}>{t.wordsEnd}</Choice> : <span>{t.wait}</span>;
      case 'news':
        return null;
      default:
        return <span>{t.wait}</span>;
    }
  }
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`btn btn-small ${on ? 'btn-gold' : 'btn-dark'}`}>{children}{on && <Tick />}</button>;
}

function SkillSheet({ skills, onClose, onUse }: { skills: SkillView[]; onClose: () => void; onUse: (k: SkillView, target: number | null) => void }) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const [target, setTarget] = useState<number | null>(null);
  return (
    <Sheet onClose={onClose}>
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
