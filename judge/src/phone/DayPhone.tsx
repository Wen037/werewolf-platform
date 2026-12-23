import { useState, type ReactNode } from 'react';
import { findBoard, roles } from '../../shared/boards.ts';
import { stageSeconds } from '../../shared/steps.ts';
import type { GameView, SkillView } from '../../shared/protocol.ts';
import { daySeats } from '../day-seats.ts';
import { dayTexts, type DayStage } from '../day-text.ts';
import { isWaiting, Label, Tick } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { Confirm, PhoneFrame, SeatColumns, Sheet } from '../ui.tsx';
import { useMarks } from '../useMarks.ts';
import { useSeconds } from '../useSeconds.ts';
import { VoteList } from '../VoteList.tsx';
import { EndGame, PeekButton, useHold } from './CardsPhone.tsx';
import { MarkSheet, markName } from './MarkSheet.tsx';
import { StatusLine } from './StatusLine.tsx';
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
  const left = useSeconds(game.endsAt, clockGap, stage.kind in room.seconds ? stageSeconds(stage, room.seconds) : 0);
  /** null is "nobody": abstain, do not shoot, or tear up the badge. */
  const [pick, setPick] = useState<number | null | undefined>(undefined);
  const [sheet, setSheet] = useState<'skill' | 'end' | 'next' | 'withdraw' | 'votes' | null>(null);
  const { marks, mark } = useMarks(game.at, mySeat);
  const [marking, setMarking] = useState<number | null>(null);
  const busy = waiting.length > 0;
  const can = live && !busy && (game.endsAt === null || left > 0);

  const task = taskNow();
  const looks = daySeats(game, stage, lang).map((look) => ({
    ...look,
    // A role that was shown to all and the judge's news come before a player's own guess.
    ...(marks[look.seat] && stage.kind !== 'news' && !game.seats[look.seat - 1]!.role ? { tag: markName(marks[look.seat]!, lang), ...(look.tone === 'normal' && roles[marks[look.seat]!]?.camp === 'wolf' ? { tone: 'marked' as const } : {}) } : {}),
    mine: look.seat === mySeat,
    ...(pick === look.seat && task ? { tone: 'picked' as const, tag: t.picked } : look.seat === mySeat && !look.tag ? { tag: t.you } : {}),
  }));
  const { title, sub } = t.heading(stage);
  /** An answer that was sent, or has arrived. */
  const sending = isWaiting(waiting, 'signup') || isWaiting(waiting, 'vote') || isWaiting(waiting, 'move') || isWaiting(waiting, 'badge') || isWaiting(waiting, 'direction');
  const answered = (stage.kind === 'signup' && day.signedUp !== undefined) || day.vote !== undefined;
  /** In a test room every seat is the host's own. */
  const leads = isHost || !!room.tester;

  /** Choosing one player, when this player has to. */
  function taskNow(): { head?: { title: string; sub: string }; label: string; none: string | null; seats: number[]; confirm: string; go: (target: number | null) => void } | null {
    if ((stage.kind === 'sheriffVote' || stage.kind === 'exileVote') && stage.voters.includes(mySeat) && day.vote === undefined) {
      return { label: t.youVote, none: t.abstain, seats: stage.candidates, confirm: t.confirmVote, go: (target) => send({ type: 'vote', target }) };
    }
    const [skill] = day.skills;
    if ((stage.kind === 'exit' || stage.kind === 'verdict') && skill) {
      const words = t.skills[skill.skill]!;
      return {
        head: { title: words.button, sub: words.text },
        label: stage.kind === 'exit' ? t.take : t.name,
        none: stage.kind === 'exit' ? t.noShoot : null,
        seats: skill.seats,
        confirm: t.confirm,
        go: (target) => { send({ type: 'move', skill: skill.skill, targets: target === null ? [] : [target] }); setPick(undefined); },
      };
    }
    if (stage.kind === 'exit' && day.badge) {
      return { head: { title: t.badgeAsk, sub: t.badgeAskText }, label: t.badgeTo, none: t.tear, seats: day.badge, confirm: t.confirm, go: (target) => { send({ type: 'badge', target }); setPick(undefined); } };
    }
    return null;
  }

  const [refused, setRefused] = useState<number | null>(null);
  const choose = (target: number | null) => {
    // Nobody can choose a player who is out, so that tap is for a mark.
    if (target !== null && target !== mySeat && (!task || game.seats[target - 1]!.out)) return setMarking(target);
    if (!can || !task) return;
    const ok = target === null || task.seats.includes(target);
    setRefused(ok ? null : target);
    if (ok) setPick(target);
  };
  const note = () => {
    if (!task) return undefined;
    if (refused !== null) return common.cannotPick(refused);
    if (pick === undefined) return stage.kind in room.seconds && left > 0 && left <= HURRY_SECONDS ? common.notSentSoon(left) : t.pickThenConfirm;
    return stage.kind in room.seconds && left <= HURRY_SECONDS ? common.notSentSoon(left) : common.notSent;
  };

  return (
    <PhoneFrame rose title={t.day(stage.day)} sub={`${common.seatNo(mySeat)} ${room.me.name}`} action={<PeekButton me={me} seat={mySeat} board={room.board} />}>
      <main className="flex flex-1 flex-col gap-2 px-5">
        <div className="min-h-20 flex-none [text-shadow:0_0_6px_#13112a,0_0_12px_#13112a]">
          <h1 className="text-[26px]">{task?.head?.title ?? title}</h1>
          <p className="mt-1 text-sm text-soft">{task?.head?.sub ?? sub}</p>
        </div>
        <div className="sticky top-(--bar-top,0px) z-5 -mx-5 flex flex-none flex-col bg-night/90 px-5 py-1">
          <div className="flex gap-2">
            {task ? (
              <button type="button" disabled={!can || pick === undefined} data-on={busy || undefined} data-ready={(can && pick !== undefined && !busy) || undefined} onClick={() => task.go(pick!)} className="btn btn-gold flex-1"><Label sending={busy}>{task.confirm}</Label></button>
            ) : leads && game.next ? (
              <button type="button" disabled={!live || busy} onClick={() => setSheet('next')} className="btn btn-gold flex-1">{t.nextStage}</button>
            ) : (
              <button type="button" disabled data-on={sending || answered || undefined} className="btn btn-gold flex-1"><Label sending={sending} done={answered} doneText={rest()}>{rest()}</Label></button>
            )}
            {!out && SKILL_STAGES.includes(stage.kind) && (
              <button type="button" onClick={() => setSheet('skill')} className="btn bg-panel text-ink">{t.skill}</button>
            )}
          </div>
          <StatusLine live={live} waiting={waiting} error={error} note={note()} />
        </div>
        <SeatColumns seats={looks} onPick={choose}>
          {task ? (
            <>
              <span className="text-sm">{task.label}</span>
              <strong className="text-2xl leading-tight">{pick === undefined ? common.notPicked : pick === null ? task.none : common.seatNo(pick)}</strong>
              {task.none && <Choice on={pick === null} onClick={() => choose(null)}>{task.none}</Choice>}
            </>
          ) : middle()}
          {TALKS.includes(stage.kind) && <span className="text-sm">{t.markHint}</span>}
          {stage.kind in room.seconds && <span className="text-sm tabular-nums">{common.left(left)}</span>}
        </SeatColumns>
        <div className="flex-1" />
        <div className="mb-3 flex justify-center gap-6">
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
            <section key={i} className="border-t-[1.5px] border-rule pt-2">
              <h3 className="font-bold">{t.voteTitle(v)}</h3>
              <VoteList votes={v.votes} />
            </section>
          ))}
          <button type="button" onClick={() => setSheet(null)} className="btn bg-rule text-ink">{common.close}</button>
        </Sheet>
      )}
      {sheet === 'end' && <EndGame busy={busy} onNo={() => setSheet(null)} send={send} />}
      {sheet === 'next' && game.next && <Confirm title={t.nextAsk} text={t.nextIs(game.next)} busy={busy} onNo={() => setSheet(null)} onYes={() => send({ type: 'next' })} />}
      {sheet === 'withdraw' && <Confirm title={t.withdrawAsk} text={t.withdrawAskText} yes={t.withdraw} busy={busy} onNo={() => setSheet(null)} onYes={() => send({ type: 'withdraw' })} />}
    </PhoneFrame>
  );

  function rest() {
    if (stage.kind === 'signup' && day.signedUp !== undefined) return t.runDone;
    if (day.vote !== undefined) return t.voted;
    return t.wait;
  }

  function middle() {
    switch (stage.kind) {
      case 'turnCheck':
        return <TurnCheck me={me} turned={day.turned!} />;
      case 'signup':
        if (out) return null;
        return (
          <>
            <span className="text-sm">{t.runAsk}</span>
            <Choice on={day.signedUp === true} onClick={() => can && send({ type: 'signup', join: true })}>{t.run}</Choice>
            <Choice on={day.signedUp === false} onClick={() => can && send({ type: 'signup', join: false })}>{t.notRun}</Choice>
          </>
        );
      case 'campaign':
      case 'speech':
        return (
          <>
            <strong className="text-3xl">{common.seatNo(stage.order[0]!)}</strong>
            <span className="text-sm">{t.firstThen(stage.clockwise)}</span>
            {/* A turned player may have to take over the knife. Everyone gets the same line, so nobody can tell who. */}
            {stage.kind === 'speech' && stage.day > 1 && findBoard(room.board)!.roles.awakenedGargoyle && <span className="text-sm">{t.lookAgain}</span>}
            {stage.kind === 'campaign' && stage.candidates.includes(mySeat) && <Choice on={false} onClick={() => can && setSheet('withdraw')}>{t.withdraw}</Choice>}
          </>
        );
      case 'lastCall':
        return stage.candidates.includes(mySeat) ? <Choice on={false} onClick={() => can && setSheet('withdraw')}>{t.withdraw}</Choice> : <span>{t.wait}</span>;
      case 'sheriffVote':
      case 'exileVote':
        if (day.vote === undefined) return <span>{t.cannotVote}</span>;
        return (
          <>
            <span className="text-sm">{t.youVote}</span>
            <strong className="text-3xl">{day.vote === null ? t.abstain : common.seatNo(day.vote)}</strong>
          </>
        );
      case 'direction':
        if (stage.sheriff !== mySeat) return <span>{t.wait}</span>;
        return (
          <>
            <Choice on={false} onClick={() => can && send({ type: 'direction', clockwise: true })}>{t.left}</Choice>
            <Choice on={false} onClick={() => can && send({ type: 'direction', clockwise: false })}>{t.right}</Choice>
          </>
        );
      case 'exit':
        if (!day.blocked) return <span>{t.wait}</span>;
        return (
          <>
            <strong className="text-xl">{t.blockedTitle}</strong>
            <span className="text-sm">{[...new Set(day.blocked.map((cause) => t.blocked[cause] ?? t.blockedOther))].join(common.list)}</span>
          </>
        );
      case 'news':
        return <div role="status" className="flex flex-col gap-2 rounded-xl bg-night/80 p-3">{stage.events.map((e, i) => <div key={i}><strong>{t.news(e)}</strong>{'votes' in e && <div className="text-sm"><VoteList votes={e.votes} /></div>}</div>)}</div>;
      default:
        return <span>{t.wait}</span>;
    }
  }
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`btn w-full ${on ? 'bg-gold text-ink' : 'bg-panel text-ink'}`}>{children}{on && <Tick />}</button>;
}

/** Everyone gets this button, and it says the same until held. */
function TurnCheck({ me, turned }: { me: Mine; turned: boolean }) {
  const { lang } = useLang();
  const t = dayTexts[lang];
  const { held, hold } = useHold(me);
  return (
    <>
      <button type="button" {...hold} className="btn w-full touch-none bg-panel text-ink select-none">{t.turnCheck}</button>
      <div className="min-h-24 text-sm">
        {held && <><strong className="block text-base">{turned ? t.turnedYes : t.turnedNo}</strong>{turned ? t.turnedYesText : t.turnedNoText}</>}
      </div>
    </>
  );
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
                <button key={x} type="button" aria-label={common.seatNo(x)} aria-pressed={target === x} onClick={() => setTarget(x)} className={`min-h-11 rounded-lg border-[1.5px] font-bold tabular-nums ${target === x ? 'border-gold bg-gold' : 'border-rule'}`}>{x}</button>
              ))}
            </div>
          )}
          <button type="button" disabled={k.pick > 0 && target === null} onClick={() => onUse(k, k.pick ? target : null)} className="btn bg-wolf text-white disabled:opacity-50">{t.skills[k.skill]!.button}</button>
        </section>
      ))}
      <button type="button" onClick={onClose} className="btn bg-rule text-ink">{common.close}</button>
    </Sheet>
  );
}
