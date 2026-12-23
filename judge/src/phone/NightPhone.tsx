import { useEffect, useState, type FormEvent, type RefObject } from 'react';
import { roles } from '../../shared/boards.ts';
import { CHAT_MAX, type ClientMessage, type GameView, type Move, type SkillView, type Stage, type TurnView } from '../../shared/protocol.ts';
import { COUNTDOWN, steps, timerOf } from '../../shared/steps.ts';
import { goneTag } from '../day-seats.ts';
import { dayTexts } from '../day-text.ts';
import { Label, Tick } from '../feedback.tsx';
import { useLang } from '../i18n.tsx';
import { learnedFrom } from '../past-text.ts';
import { Clock, PhoneFrame, SeatColumns, seatSize, type SeatLook } from '../ui.tsx';
import { useSeconds } from '../useSeconds.ts';
import { RoleMark, SkillMark, marksOf } from './SkillMark.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

type NightStage = Extract<Stage, { kind: 'night' }>;
interface Choice {
  skill: string | null;
  seats: number[];
  option: string | null;
  skip: boolean;
}
const nothing: Choice = { skill: null, seats: [], option: null, skip: false };

/** What the buttons in the middle do. */
interface Actions {
  skill: (k: SkillView) => void;
  option: (choice: string) => void;
  voteNone: () => void;
  skip: () => void;
}

/** What the server has, and what is on its way there. */
const picksNow = (picks: Move[], waiting: ClientMessage[]): Move[] =>
  waiting.reduce((now, m) => {
    if (m.type === 'choose') return [...now.filter((x) => x.skill !== m.skill), m];
    return m.type === 'takeBack' ? now.filter((x) => m.skill !== undefined && x.skill !== m.skill) : now;
  }, picks);

/**
 * Every phone keeps this same layout all night, whether or not it is the player's turn,
 * so nobody can tell from across the table who is acting. The host's phone too.
 */
export function NightPhone({ room, live, waiting, error, send, game, stage, turn: known, clockGap, draft }: PhoneProps & {
  game: GameView;
  stage: NightStage;
  turn: TurnView | null;
  clockGap: number;
  /** Outlives the step: where a choice was made but never confirmed. */
  draft: RefObject<string>;
}) {
  const { lang, t } = useLang();
  const me = room.me.seat!;
  const step = stage.part === 'fall' ? null : stage.step;
  const acting = stage.part === 'act';
  const most = step ? room.seconds[timerOf(step, stage.night)]! : 0;
  const left = useSeconds(acting ? game.endsAt : null, clockGap, most);
  const [choice, setChoice] = useState<Choice>(() => {
    // What was picked before the page was opened again.
    const last = known?.picks.at(-1);
    return last ? { skill: last.skill, seats: last.targets, option: last.choice ?? null, skip: false } : nothing;
  });
  /** A seat that was tapped but cannot be picked. */
  const [refused, setRefused] = useState<number | null>(null);

  const team = known?.skills.find((k) => k.team);
  const moving = waiting.flatMap((m) => (m.type === 'move' ? [m] : []));
  // My own vote shows at once, before the server has it.
  const newVote = moving.findLast((m) => m.skill === team?.skill);
  const turn: TurnView | null = known && { ...known, picks: picksNow(known.picks, waiting), ...(newVote && { votes: { ...known.votes, [me]: newVote.targets[0] ?? null } }) };
  const sending = moving.length > 0;
  // The choice stays on screen until the server has it.
  const used = turn?.used.length ?? 0;
  const [usedBefore, setUsedBefore] = useState(used);
  if (used !== usedBefore) {
    setUsedBefore(used);
    setChoice(nothing);
  }

  const solo = turn?.skills.filter((k) => !k.team) ?? [];
  const vote = turn?.votes?.[me];
  // With one skill there is nothing to choose between, so it starts selected.
  const single = !team && solo.length === 1 && !turn?.potions && solo[0]!.pick > 0 ? solo[0]! : null;
  const active = single ?? solo.find((k) => k.skill === choice.skill) ?? null;
  // Only the attacked player can be saved, so the witch does not have to point at them.
  const only = active?.skill === 'save' && active.seats.length === 1;
  const finished = !!turn && !team && !solo.length && turn.used.length > 0;
  // Votes can change at any time; anything else waits until the last tap is confirmed.
  const canPick = live && !(sending && !team) && !!turn && !finished && left > 0;

  /** Shows a choice. Unless it has to be confirmed, the server gets it as soon as it is complete, and loses it when it no longer is. */
  const change = (next: Choice, k: SkillView | null) => {
    setRefused(null);
    setChoice(next);
    if (!turn || !k || k.confirm) return;
    if (next.seats.length === k.pick && (!k.choices.length || next.option !== null)) send({ type: 'choose', skill: k.skill, targets: next.seats, choice: next.option ?? undefined });
    else if (turn.picks.some((m) => m.skill === k.skill)) send({ type: 'takeBack', skill: k.skill });
  };
  const tap = (seat: number) => {
    if (!canPick) return;
    const from = team ?? (active?.pick ? active : null);
    if (from && !from.seats.includes(seat)) return setRefused(seat);
    if (team) {
      setRefused(null);
      send(vote === seat ? { type: 'takeBack', skill: team.skill } : { type: 'move', skill: team.skill, targets: [seat] });
    } else if (active?.pick && !only) {
      const rest = choice.seats.filter((x) => x !== seat);
      const seats = rest.length < choice.seats.length ? rest : [...rest, seat].slice(-active.pick);
      change({ ...choice, skill: active.skill, seats, skip: false }, active);
    }
  };
  const act: Actions = {
    skill: (k) => {
      if (!canPick) return;
      const picked = turn.picks.find((m) => m.skill === k.skill);
      // Nothing to point at, so a second tap takes it back.
      const whole = !k.pick || (k.skill === 'save' && k.seats.length === 1);
      if (whole && !k.confirm && picked) {
        send({ type: 'takeBack', skill: k.skill });
        return setChoice(nothing);
      }
      if (turn.potions && !picked && turn.picks.length) send({ type: 'takeBack' });
      const next = { ...nothing, skill: k.skill, seats: picked?.targets ?? (whole && k.pick ? k.seats : []), option: picked?.choice ?? null };
      if (picked) setChoice(next);
      else change(next, k);
    },
    option: (option) => canPick && change({ ...choice, skill: active!.skill, option, skip: false }, active),
    voteNone: () => canPick && team && send({ type: 'move', skill: team.skill, targets: [] }),
    skip: () => {
      if (!canPick) return;
      if (turn.picks.length) send({ type: 'takeBack' });
      change({ ...nothing, skip: true }, null);
    },
  };
  const filled = !!active && choice.seats.length === active.pick && (!active.choices.length || choice.option !== null);
  const canConfirm = canPick && !!active?.confirm && !choice.skip && filled;
  const confirm = () => {
    setRefused(null);
    send({ type: 'move', skill: active!.skill, targets: choice.seats, choice: choice.option ?? undefined });
  };

  const unsent = !!active?.confirm && (choice.option !== null || choice.seats.length > 0);
  const here = `${me}:${stage.night}:${step}`;
  const [missed] = useState(() => !acting && draft.current === here);
  useEffect(() => {
    if (acting) draft.current = unsent ? here : '';
  });
  const note = () => {
    if (missed) return t.notSentLate;
    if (finished) return t.eyesClosed;
    if (!canPick || turn.sealed || (!team && !solo.length)) return undefined;
    if (refused !== null) return t.cannotPick(refused);
    if (unsent) return left <= COUNTDOWN ? t.notSentSoon(left) : t.notSent;
    if (choice.skip) return undefined;
    if (vote !== undefined || turn.picks.length) return t.counts;
    if (active && choice.seats.length && choice.seats.length < active.pick) return t.pickMore(active.pick - choice.seats.length);
    if (team || active?.pick) return t.pickSeatFirst;
    return step && steps[step]!.confirm ? t.pickFirst : undefined;
  };
  const failed = !!error && !sending && !team && filled;

  const who = step ? steps[step]!.name[lang] : '';
  // Whom the Hidden Wolf mimicked, as long as the game lasts.
  const learned = turn && turn.lucky === undefined ? learnedFrom(game.me?.past ?? []) : null;
  const { head, text } = useHead(turn, active, me, learned, choice.skip, step, acting, who);
  const marks = marksOf(turn, me);
  const looks = room.seats.map(({ seat }) => ({
    ...withRole(seat, learned, lang, withExit(goneTag(game.seats[seat - 1]!, lang), lookOf(seat, me, turn, marks.get(seat), game.me?.mimic ?? null, game.me?.cards[0]?.role ?? null, choice.seats, active?.skill, game.me?.armed ?? null, t, lang))),
    dim: canPick && !!active?.pick && !active.seats.includes(seat),
    ...(seat === me && game.me?.turned ? { label: dayTexts[lang].turned } : {}),
  }));

  // The pack's words stay in the middle until dawn, also after its step.
  const lines = turn ? turn.chat ?? [] : (game.me?.past ?? []).flatMap((n) => (n.kind === 'chat' && n.night === stage.night ? n.lines : []));
  const unsentLines = waiting.flatMap((m) => (m.type === 'chat' ? [m.text] : []));
  /** Chosen, and nothing to confirm. */
  const settled = !!turn && !active?.confirm && (choice.skip || turn.picks.length > 0);
  /** Everyone knows which step it is, so the button is there on every phone or on none. */
  const foot = step && acting && steps[step]!.confirm ? (
    <button type="button" disabled={!canConfirm} onClick={confirm} data-on={sending || finished || settled || undefined} data-ready={canConfirm || undefined} className="btn-seat btn-night">
      {!turn || onlyLook(turn) ? t.wait : <Label sending={sending} done={finished || settled} doneText={finished ? t.confirmed : t.picked}>{failed ? t.retry : t.confirm}</Label>}
    </button>
  ) : null;

  return (
    <PhoneFrame night rose title={t.night(stage.night)} sub={step ? t.phase(who) : t.closeEyes}>
      <main className="flex flex-1 flex-col gap-2 px-5 pb-3" style={seatSize(room.seats.length, '11.5rem')}>
        <StatusLine live={live} waiting={waiting} error={error} note={note()} />
        <SeatColumns seats={looks} onPick={tap} foot={foot}>
          {/* The same on every phone, whoever is acting. */}
          <div className={acting ? '' : 'invisible'}><Clock night left={left} most={most} /></div>
          <div>
            <h1 className="text-[22px]">{head}</h1>
            {text && <p className="mt-1 text-[13px] leading-snug text-[#a89eca]">{text}</p>}
          </div>
          {game.me?.armed && !turn && <strong className="text-[17px] leading-snug text-balance text-[#f0708f]">{t.armed}</strong>}
          {turn && <Middle turn={turn} team={team} solo={solo} single={single} active={active} me={me} vote={vote} choice={choice} used={turn.used} learned={learned?.role ?? null} act={act} />}
          <ChatLines lines={lines} unsent={unsentLines} me={me} />
        </SeatColumns>
        {turn?.chat && <ChatBox key={me} id={`${here}:${game.at}`} label={turn.babies ? t.babyChat : t.packChat} open={live && left > 0} send={(line) => send({ type: 'chat', text: line })} />}
      </main>
    </PhoneFrame>
  );
}

function useHead(turn: TurnView | null, active: SkillView | null, me: number, learned: { seat: number; role: string } | null, skipped: boolean, step: string | null, acting: boolean, who: string) {
  const { lang, t } = useLang();
  const say = (head: string, text: string) => ({ head, text });
  if (!acting && step) return say(step === 'luckyNotice' ? t.allClose : t.whoClose(who), t.listen);
  if (!turn) return say(t.closeEyes, acting && step !== 'luckyNotice' ? t.othersTurn(who) : t.listen);
  if (turn.lucky !== undefined) return say(turn.lucky ? t.luckyYes : t.luckyNo, t.luckyText);
  if (turn.canShoot !== undefined) return say(turn.canShoot ? t.canShoot : t.cannotShoot, t.shootText);
  if (turn.babies) return say(t.babyYes, t.babyText);
  if (turn.sealed) return turn.teammates ? say(t.packBlocked, t.packBlockedText) : say(t.blocked, t.blockedText);
  if (turn.teammates) return say(t.skills.knife!.title, t.packText);

  const checked = turn.used.find((u) => u.skill === 'check')?.targets[0];
  const result = turn.checked?.findLast((c) => c.seat === checked);
  if (result) return say(t.isRole(result.seat, resultName(result.result, t, lang)), t.onlyYou);
  if (learned && turn.used.some((u) => u.skill === 'mimic')) return say(t.learnedRole(learned.seat, roles[learned.role]!.name[lang], learned.role in t.mimicGives), t.mimicGives[learned.role] ?? t.mimicNothing);
  if (turn.dancing) return active?.skill === 'mask' ? say(t.skills.mask!.title, t.skills.mask!.text) : say(t.dancing(turn.dancing.seat, turn.dancing.yes), t.onlyYou);
  if (turn.exiled !== undefined) return turn.exiled ? say(t.isRole(turn.exiled.seat, resultName(turn.exiled.camp, t, lang)), t.onlyYou) : say(t.nobodyExiled, t.listen);
  if (skipped) return say(skipLabelOf(turn, t), t.skipped);
  const last = turn.used.at(-1);
  if (last && !turn.skills.length && t.did[last.skill]) return say(t.did[last.skill]!(last.targets), t.onlyYou);
  if (turn.knives !== undefined && (!active || (active.skill === 'save' && active.seats.length === 1))) {
    const { knives } = turn;
    const mine = knives?.includes(me) && !turn.skills.some((k) => k.skill === 'save' && k.seats.includes(me)) && turn.potions?.save;
    const text = t.potionText + (mine ? t.cannotSaveSelf : '');
    if (!knives) return say(t.hitUnknown, text);
    if (!knives.length) return say(t.hitNobody, text);
    return say(knives.length === 1 && knives[0] === me ? t.hitYou : t.hitTonight(knives), text);
  }
  const words = t.skills[(active ?? turn.skills[0])?.skill ?? turn.used[0]?.skill ?? ''];
  if (words) return say((learned && !turn.votes && t.learnedAsk[turn.skills[0]?.skill ?? '']) || words.title, words.text);
  return learned ? say(learned.role === 'witch' ? t.usedUp(t.skills.poison!.button) : t.nothingTonight, t.mimicked(learned.seat, roles[learned.role]!.name[lang])) : say(t.nothingToDo, t.listen);
}

function Middle({ turn, team, solo, single, active, me, vote, choice, used, learned, act }: {
  turn: TurnView;
  team: SkillView | undefined;
  solo: SkillView[];
  single: SkillView | null;
  active: SkillView | null;
  me: number;
  vote: number | null | undefined;
  choice: Choice;
  used: TurnView['used'];
  /** The role a mimic has just given this player. */
  learned: string | null;
  act: Actions;
}) {
  const { lang, t } = useLang();
  const big = (label: string, value: string) => (
    <>
      <span className="text-sm">{label}</span>
      <strong className="text-2xl leading-tight">{value}</strong>
    </>
  );
  if (turn.lucky !== undefined) return big(t.luckyGift, turn.lucky ? t.gifts[turn.lucky]! : t.none);
  if (turn.canShoot !== undefined) return big(t.shootLabel, turn.canShoot ? t.shootYes : t.shootNo);
  if (turn.babies) return big(t.babyOthers, turn.babies.filter((x) => x !== me).map(t.seatNo).join(t.list) || t.none);
  if (turn.sealed) return big('', t.skillOff);

  if (team) {
    const aims = new Map<number, number[]>();
    for (const [by, target] of Object.entries(turn.votes ?? {})) if (target !== null) aims.set(target, [...(aims.get(target) ?? []), Number(by)]);
    const slaughter = solo.find((k) => k.skill === 'slaughter');
    return (
      <>
        {[...aims].sort((a, b) => b[1].length - a[1].length || a[0] - b[0]).map(([target, by]) => (
          <span key={target}>
            {t.killLine(t.killers(by.includes(me), by.filter((x) => x !== me)))}
            <strong className="whitespace-nowrap text-[#f0a9bc]">{t.seatNo(target)}</strong>
          </span>
        ))}
        {vote === null && <span className="text-sm">{t.noKillPicked}</span>}
        {vote === undefined && <span className="text-sm">{t.notPicked}</span>}
        {slaughter && (
          <NightButton on={turn.picks.some((m) => m.skill === 'slaughter')} onClick={() => act.skill(slaughter)}>{t.slaughter}</NightButton>
        )}
        <NightButton on={vote === null} onClick={act.voteNone}>{t.noKill}</NightButton>
      </>
    );
  }

  const words = active && t.skills[active.skill];
  const chosen = choice.seats.length ? choice.seats.map(t.seatNo).join(t.list) : null;
  const known = turn.exiled ? t.seatNo(turn.exiled.seat) : '';
  const usedText = [...used.flatMap((u) => u.targets).map(t.seatNo), ...used.flatMap((u) => (u.choice ? [t.gifts[u.choice]!] : []))].join(t.list);
  const potion = (skill: string, seat: number) => (skill === 'poison' ? t.poisonSeat(seat) : seat === me ? t.saveSelf : t.save(seat));
  const picked = () => {
    if (choice.skip) return skipLabel;
    if (turn.potions && active) return chosen ? potion(active.skill, choice.seats[0]!) : t.tapSeat;
    if (turn.potions && used[0]) return potion(used[0].skill, used[0].targets[0]!);
    if (learned && used.some((u) => u.skill === 'mimic')) return roles[learned]!.name[lang];
    if (chosen) return chosen;
    if (solo.length) return words && !active.pick ? words.button : turn.potions ? t.pickPotion : t.notPicked;
    return usedText || (used.length ? t.picked : known);
  };
  const skipLabel = skipLabelOf(turn, t);
  /** What follows once the Masked Wolf has looked for a dancer. */
  const masked = () => {
    const given = used.find((u) => u.skill === 'mask');
    if (given) return <span>{t.did.mask!(given.targets)}</span>;
    if (choice.skip) return <span>{skipLabel}</span>;
    if (active?.skill !== 'mask') return null;
    return choice.seats[0] ? <strong className="text-xl">{t.maskTo(choice.seats[0])}</strong> : <span>{t.giveMask}</span>;
  };
  /** Both bottles always show, so an empty or useless one says why it cannot be used. */
  const bottle = (skill: 'save' | 'poison') => {
    const k = solo.find((x) => x.skill === skill);
    const name = t.skills[skill]!.button;
    if (k) return <NightButton key={skill} on={active === k} onClick={() => act.skill(k)}>{name}</NightButton>;
    let why = t.cannotUse;
    if (used.length) why = t.onePerNight;
    else if (skill === 'save' && !turn.knives?.length) why = t.nobodyHit;
    else if (skill === 'save' && turn.knives?.includes(me)) why = t.notYourself;
    return <NightButton key={skill} on={false} disabled>{turn.potions![skill] ? t.notTonight(name, why) : t.usedUp(name)}</NightButton>;
  };
  return (
    <>
      {turn.potions && <span className="text-sm">{t.potions(turn.potions.save, turn.potions.poison)}</span>}
      {!turn.potions && active && active.pick > 1 && <span className="text-sm">{t.pickN(active.pick)}</span>}
      {turn.dancing ? (
        <>
          <strong className="text-2xl leading-tight">{t.dancing(turn.dancing.seat, turn.dancing.yes)}</strong>
          {masked()}
        </>
      ) : <strong className="text-2xl leading-tight">{picked()}</strong>}
      {turn.potions ? (['save', 'poison'] as const).map(bottle) : !single && solo.map((k) => (
        <NightButton key={k.skill} on={active === k} onClick={() => act.skill(k)}>{t.skills[k.skill]?.button ?? k.skill}</NightButton>
      ))}
      {active?.choices.map((c) => (
        <NightButton key={c} on={choice.option === c} onClick={() => act.option(c)}>{t.gifts[c] ?? c}</NightButton>
      ))}
      {solo.length > 0 && !solo.some((k) => k.required) && (
        <NightButton on={choice.skip} onClick={act.skip}>{skipLabel}</NightButton>
      )}
    </>
  );
}

function NightButton({ on, disabled, onClick, children }: { on: boolean; disabled?: boolean; onClick?: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={on} disabled={disabled} onClick={onClick} data-on={on || undefined} className="btn-night min-h-11 w-full rounded-lg px-2 py-1 text-[15px] font-bold">
      {children}{on && <Tick />}
    </button>
  );
}

/** What the pack or the Golden Babies wrote tonight, newest at the bottom and always in view. */
function ChatLines({ lines, unsent, me }: { lines: { seat: number; text: string }[]; unsent: string[]; me: number }) {
  const { t } = useLang();
  // A line can show up in the chat a moment before the server confirms it, and must not be there twice.
  const arrived = lines.findLast((c) => c.seat === me)?.text;
  const pending = unsent[0]?.trim() === arrived ? unsent.slice(1) : unsent;
  if (!lines.length && !pending.length) return null;
  return (
    <div className="flex max-h-32 w-full flex-col-reverse overflow-y-auto rounded-xl bg-[#0b0a18]/75 px-3 py-2 text-left text-[15px] leading-snug">
      <div>
        {lines.map((c, i) => (
          <p key={i} className="wrap-anywhere"><strong className="text-[#f0a9bc]">{c.seat === me ? t.you : t.seatNo(c.seat)}</strong> {c.text}</p>
        ))}
        {pending.map((text, i) => <p key={`unsent${i}`} className="wrap-anywhere text-[#a89eca]">{t.sending} {text}</p>)}
      </div>
    </div>
  );
}

/** What was typed but not sent, so that it is still there after a look at another player's phone in a test room. */
const typed = new Map<string, string>();

function ChatBox({ id, label, open, send }: { id: string; label: string; open: boolean; send: (text: string) => void }) {
  const { t } = useLang();
  const [draft, setText] = useState(typed.get(id) ?? '');
  const setDraft = (text: string) => { typed.set(id, text); setText(text); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!open || !draft.trim()) return;
    send(draft);
    setDraft('');
  };
  return (
    <form onSubmit={submit} aria-label={label} className="sticky bottom-3 z-5 mt-1 flex flex-none overflow-hidden rounded-[14px] border-[1.5px] border-[#5b5085] bg-[#1a1433]">
      <input
        aria-label={t.chatHint}
        disabled={!open}
        maxLength={CHAT_MAX}
        autoComplete="off"
        placeholder={`${label}${t.colon}${t.chatHint}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="h-12 min-w-0 flex-1 bg-transparent px-3 text-base placeholder:text-[#a89eca]"
      />
      <button disabled={!open} className={`w-18 font-bold ${open && draft.trim() ? 'bg-[#4e4478] text-white' : 'text-[#a89eca]'}`}>{t.sendChat}</button>
    </form>
  );
}

/** There is something to read and nothing to choose. */
const onlyLook = (turn: TurnView) => (turn.sealed && !turn.skills.length) || [turn.lucky, turn.canShoot, turn.exiled, turn.babies].some((x) => x !== undefined);

type Texts = ReturnType<typeof useLang>['t'];
type Lang = ReturnType<typeof useLang>['lang'];

const skipLabelOf = (turn: TurnView, t: Texts) => (turn.potions ? t.noPotion : (t.skills[turn.skills.find((k) => !k.team)?.skill ?? '']?.skip ?? t.skip));
const resultName = (result: string, t: Texts, lang: Lang) => (result === 'wolf' ? t.wolf : result === 'good' ? t.good : roles[result]!.name[lang]);

/** Everyone knows who is out, so every phone shows it, also under whatever else that seat shows. */
function withExit(gone: string | null, look: SeatLook): SeatLook {
  if (!gone) return look;
  return look.tone === 'night' ? { ...look, tone: 'nightOut', tag: gone } : { ...look, out: true };
}

/** Keeps the role the Hidden Wolf took on the seat it came from, whatever else that seat shows. */
function withRole(seat: number, learned: { seat: number; role: string } | null, lang: Lang, look: SeatLook): SeatLook {
  if (learned?.seat !== seat) return look;
  const plain = look.tone === 'night';
  return { ...look, badge: <RoleMark role={learned.role} />, ...(plain ? { tone: 'nightPicked', tag: roles[learned.role]!.name[lang] } : {}) };
}

function lookOf(seat: number, me: number, turn: TurnView | null, mark: string | undefined, mimic: string | null, role: string | null, picks: number[], skill: string | undefined, armed: number[] | null, t: Texts, lang: Lang): SeatLook {
  const mine = seat === me;
  // Every wolf acts in the pack's step, so a special one sees there which wolf it is.
  const special = turn?.teammates && role && role !== 'wolf' && roles[role]!.camp === 'wolf' ? roles[role]!.name[lang] : t.you;
  const you = mine ? special : '';
  const look = (tone: SeatLook['tone'], tag: string): SeatLook => ({ seat, mine, tone, tag });
  if (!turn) return look('night', you);
  if (picks.includes(seat)) return { ...look('nightPicked', t.picked), mark: skill && <SkillMark skill={skill} /> };
  if (mark === 'mimic' && mimic) return look('nightPicked', roles[mimic]!.name[lang]);
  if (mark === 'peek' && turn.dancing) return look('nightPicked', turn.dancing.yes ? t.inPool : t.notInPool);
  if (mark && t.marks[mark]) return { ...look('nightPicked', t.marks[mark]), mark: <SkillMark skill={mark} /> };
  const seen = turn.checked?.findLast((c) => c.seat === seat);
  if (seen) return look(seen.result === 'wolf' || roles[seen.result]?.camp === 'wolf' ? 'nightWolf' : 'nightGood', resultName(seen.result, t, lang));
  if (Object.values(turn.votes ?? {}).includes(seat)) return { ...look(turn.votes![me] === seat ? 'nightPicked' : 'nightHit', t.kill), mark: <SkillMark skill="knife" /> };
  if (turn.teammates?.includes(seat)) return look('nightWolf', you || t.pack);
  if (turn.babies?.includes(seat)) return look('nightGold', you || t.baby);
  if (turn.knives?.includes(seat)) return look('nightHit', you || t.hit);
  if (turn.exiled?.seat === seat) return look(turn.exiled.camp === 'wolf' ? 'nightWolf' : 'nightGood', resultName(turn.exiled.camp, t, lang));
  if (armed?.includes(seat)) return look('nightWolf', t.small);
  return look('night', you);
}
