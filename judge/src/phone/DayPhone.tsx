import { useState, type ReactNode } from 'react';
import type { GameView, SkillView } from '../../shared/protocol.ts';
import { daySeats } from '../day-seats.ts';
import { dayTexts, type DayStage } from '../day-text.ts';
import { useLang } from '../i18n.tsx';
import { Confirm, PhoneFrame, SeatColumns, Sheet } from '../ui.tsx';
import { useSeconds } from '../useSeconds.ts';
import { PeekButton, useHold } from './CardsPhone.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { Mine, PhoneProps } from './types.ts';

type Props = PhoneProps & { game: GameView; me: Mine; stage: Exclude<DayStage, { kind: 'over' }>; clockGap: number };

/** Stages in which some role may step in. Everyone still in the game gets the same button. */
const SKILL_STAGES = ['signup', 'campaign', 'sheriffVote', 'direction', 'speech', 'exilePk'];

export function DayPhone({ room, live, busy, error, send, game, me, stage, clockGap }: Props) {
  const { lang, t: common } = useLang();
  const t = dayTexts[lang];
  const mySeat = room.me.seat!;
  const day = me.day!;
  const isHost = room.me.kind === 'host';
  const out = game.seats[mySeat - 1]!.out !== null;
  const left = useSeconds(game.endsAt, clockGap, room.seconds[stage.kind] ?? 0);
  /** null is "nobody": abstain, do not shoot, or tear up the badge. */
  const [pick, setPick] = useState<number | null | undefined>(undefined);
  const [sheet, setSheet] = useState<'skill' | 'end' | null>(null);
  const can = live && !busy && (game.endsAt === null || left > 0);

  const task = taskNow();
  const looks = daySeats(game, stage, lang).map((look) => ({
    ...look,
    mine: look.seat === mySeat,
    ...(pick === look.seat && task ? { tone: 'picked' as const, tag: t.picked } : look.seat === mySeat && !look.tag ? { tag: t.you } : {}),
  }));
  const { title, sub } = t.heading(stage);
  const talkEnd = { campaign: t.endCampaign, speech: t.endSpeech, exilePk: t.endPk, lastWords: t.endWords }[stage.kind as string];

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

  const tap = (seat: number) => can && task?.seats.includes(seat) && setPick(seat);

  return (
    <PhoneFrame rose title={t.day(stage.day)} sub={`${common.seatNo(mySeat)} ${room.me.name}`} action={<PeekButton me={me} board={room.board} />}>
      <main className="flex flex-1 flex-col gap-2 px-5">
        <div className="min-h-20 flex-none [text-shadow:0_0_6px_#13112a,0_0_12px_#13112a]">
          <h1 className="text-[26px]">{task?.head?.title ?? title}</h1>
          <p className="mt-1 text-sm text-soft">{task?.head?.sub ?? sub}</p>
        </div>
        <div className="sticky top-(--bar-top,0px) z-5 -mx-5 flex flex-none flex-col bg-night/90 px-5 py-1">
          <div className="flex gap-2">
            {task ? (
              <button type="button" disabled={!can || pick === undefined} onClick={() => task.go(pick!)} className="btn btn-gold flex-1">{task.confirm}</button>
            ) : isHost && talkEnd ? (
              <button type="button" disabled={!live} onClick={() => send({ type: 'next' })} className="btn btn-gold flex-1">{talkEnd}</button>
            ) : (
              <button type="button" disabled className="btn btn-gold flex-1">{waiting()}</button>
            )}
            {!out && SKILL_STAGES.includes(stage.kind) && (
              <button type="button" onClick={() => setSheet('skill')} className="btn bg-panel text-ink">{t.skill}</button>
            )}
          </div>
          <StatusLine live={live} busy={busy} error={error} />
        </div>
        <SeatColumns seats={looks} onPick={tap}>
          {task ? (
            <>
              <span className="text-sm">{task.label}</span>
              <strong className="text-2xl leading-tight">{pick === undefined ? common.notPicked : pick === null ? task.none : common.seatNo(pick)}</strong>
              {task.none && <Choice on={pick === null} onClick={() => can && setPick(null)}>{task.none}</Choice>}
            </>
          ) : middle()}
          {stage.kind in room.seconds && <span className="text-sm tabular-nums">{common.left(left)}</span>}
        </SeatColumns>
        <div className="flex-1" />
        {isHost && <button type="button" className="mb-3 min-h-11 text-sm font-bold underline" onClick={() => setSheet('end')}>{common.endGame}</button>}
      </main>
      {sheet === 'skill' && (
        <SkillSheet skills={day.skills} onClose={() => setSheet(null)} onUse={(k, target) => { send({ type: 'move', skill: k.skill, targets: target === null ? [] : [target] }); setSheet(null); }} />
      )}
      {sheet === 'end' && <Confirm title={common.endGame} text={common.endGameAsk} onNo={() => setSheet(null)} onYes={() => send({ type: 'endGame' })} />}
    </PhoneFrame>
  );

  function waiting() {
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
            {stage.kind === 'campaign' && stage.candidates.includes(mySeat) && <Choice on={false} onClick={() => can && send({ type: 'withdraw' })}>{t.withdraw}</Choice>}
          </>
        );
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
            <Choice on={false} onClick={() => can && send({ type: 'direction', clockwise: true })}>{t.up}</Choice>
            <Choice on={false} onClick={() => can && send({ type: 'direction', clockwise: false })}>{t.down}</Choice>
          </>
        );
      case 'news':
        return <div role="status" className="flex flex-col gap-2 rounded-xl bg-night/80 p-3">{stage.events.map((e, i) => <strong key={i}>{t.news(e)}</strong>)}</div>;
      default:
        return <span>{t.wait}</span>;
    }
  }
}

function Choice({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={`btn w-full ${on ? 'bg-gold text-ink' : 'bg-panel text-ink'}`}>{children}</button>;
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
