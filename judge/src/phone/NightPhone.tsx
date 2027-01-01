import { useState, type FormEvent } from 'react';
import { nameOn, roles, wordsOn } from '../../shared/boards.ts';
import { CHAT_MAX, type ChatText, type ClientMessage, type GameView, type Move, type PastNote, type SkillView, type Stage, type TurnView } from '../../shared/protocol.ts';
import { DAWN_COUNTDOWN, nightSeconds, steps } from '../../shared/steps.ts';
import { goneTag } from '../day-seats.ts';
import { dayTexts } from '../day-text.ts';
import { Label, Tick } from '../feedback.tsx';
import { useHints } from '../hints.ts';
import { useLang } from '../i18n.tsx';
import { guessLook, knownTo } from '../known.ts';
import { chatText, learnedFrom } from '../past-text.ts';
import { faceOf } from '../Face.tsx';
import { Clock, PhoneFrame, robotSeat, SeatColumns, seatSize, type SeatLook } from '../ui.tsx';
import { skillLine } from '../review-text.ts';
import { useMarks } from '../useMarks.ts';
import { PackVotes } from '../VoteList.tsx';
import { useSeconds } from '../useSeconds.ts';
import { SkillMark, marksOf } from './SkillMark.tsx';
import { StatusLine } from './StatusLine.tsx';
import type { PhoneProps } from './types.ts';

type NightStage = Extract<Stage, { kind: 'night' }>;
interface Choice {
  skill: string | null;
  seats: number[];
  option: string | null;
  /** The witch keeps her potions tonight. */
  skip: boolean;
}
/** Waking up without being sure to be the one who is called. A player whose eyes are open has decided, so one tap is enough and nothing is asked. */
const OPEN = 'openEyes';
const nothing: Choice = { skill: null, seats: [], option: null, skip: false };

/** What the buttons in the middle do. */
interface Actions {
  skill: (k: SkillView) => void;
  option: (choice: string) => void;
  voteNone: () => void;
  noPotion: () => void;
  /** A wolf who kills alone decides not to. */
  noKnife: () => void;
  open: () => void;
  cancel: () => void;
}
const isKnife = (skill: string) => skill === 'knife' || skill === 'extraKnife';
/** Several seats at once, or a kill. Anything else is taken back with a second tap on the seat. */
const canCancel = (k: SkillView) => k.pick > 1 || isKnife(k.skill);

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
export function NightPhone({ room, live, waiting, error, send, game, stage, turn: known, clockGap }: PhoneProps & {
  game: GameView;
  stage: NightStage;
  turn: TurnView | null;
  clockGap: number;
}) {
  const { lang, t } = useLang();
  const me = room.me.seat!;
  const step = 'step' in stage ? stage.step : null;
  const acting = stage.part === 'act';
  /** Nobody acts yet: whoever believes to be called opens their eyes. */
  const waking = stage.part === 'wake';
  const dawn = stage.part === 'dawn';
  const most = nightSeconds(stage, room.seconds);
  const left = useSeconds(most ? game.endsAt : null, clockGap, most);
  const counting = acting || waking || (dawn && left <= DAWN_COUNTDOWN);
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
  const single = !team && solo.length === 1 && !turn?.potions && (solo[0]!.pick > 0 || solo[0]!.choices.length > 0) ? solo[0]! : null;
  const active = single ?? solo.find((k) => k.skill === choice.skill) ?? null;
  // Only the attacked player can be saved, so the witch does not have to point at them.
  const only = active?.skill === 'save' && active.seats.length === 1;
  /** Confirmed to use nothing. The server has nothing to know about that. */
  const [passed, setPassed] = useState(false);
  const finished = !!turn && !team && ((!solo.length && turn.used.length > 0) || passed);
  // Votes can change at any time; anything else waits until the last tap is confirmed.
  const canPick = live && !(sending && !team) && !!turn && !finished && !turn.kill && left > 0;
  /** A wolf confirms the kill, and then waits for the rest of the pack. */
  const killing = !!turn?.unsure;
  const killSent = waiting.some((m) => m.type === 'confirmKill');
  const killSure = killing && !turn.unsure!.includes(me);
  const killChosen = team ? vote !== undefined : choice.skip || !!turn?.picks.some((m) => isKnife(m.skill));
  const canConfirmKill = canPick && killing && !killSure && killChosen && !waiting.length;

  /** Shows a choice. The server gets it as soon as it is complete, and loses it when it no longer is. */
  const change = (next: Choice, k: SkillView | null) => {
    setRefused(null);
    setChoice(next);
    if (!turn || !k) return;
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
      if (whole && picked) {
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
    noPotion: () => {
      if (!canPick) return;
      if (turn.picks.length) send({ type: 'takeBack' });
      change({ ...nothing, skip: true }, null);
    },
    noKnife: () => {
      if (!canPick) return;
      if (turn.picks.length) send({ type: 'takeBack' });
      change({ ...nothing, skip: true }, null);
    },
    open: () => canPick && send({ type: 'move', skill: OPEN, targets: [], choice: step! }),
    cancel: () => canPick && change({ ...choice, seats: [], option: null }, active),
  };
  const filled = !!active && choice.seats.length === active.pick && (!active.choices.length || choice.option !== null);
  const canConfirm = canPick && (filled || choice.skip);
  /** Confirming one of two kills must not end the turn while the other is still to be chosen. */
  const otherKnife = killing && !team && filled && isKnife(active.skill) && solo.some((k) => isKnife(k.skill) && !turn.picks.some((m) => m.skill === k.skill));
  const confirm = () => {
    setRefused(null);
    if (otherKnife) return send({ type: 'move', skill: active.skill, targets: choice.seats });
    if (killing) return send({ type: 'confirmKill' });
    if (choice.skip) return setPassed(true);
    send({ type: 'move', skill: active!.skill, targets: choice.seats, choice: choice.option ?? undefined });
  };

  const here = `${me}:${stage.night}:${step}`;
  const note = () => (canPick && refused !== null ? t.cannotPick(refused) : undefined);
  /** Without them the line still shows during a step, on every phone: nobody may miss when to close their eyes. */
  const hints = useHints().on;
  /** Whoever has their eyes open is told when to close them, before the next role wakes. Every phone has a line here, so this one tells nobody who acts. */
  const tip = () => {
    const tips = t.nightTips;
    // Its lines are in the middle.
    if (dawn) return undefined;
    if (!turn) {
      if (game.seats[me - 1]!.out) return tips.out;
      if (waking && woke) return woke.right ? tips.awake : tips.shut;
      return tips.asleep;
    }
    if (turn.open) return tips.openEyes;
    if (finished && !turn.used.some((u) => FINDS.has(u.skill))) return tips.done;
    return tips.shut;
  };
  const failed = !!error && !sending && !team && filled;

  const who = step ? wordsOn(steps[step]!.name[lang], room.board) : '';
  // Whom the Hidden Wolf mimicked, as long as the game lasts.
  const learned = turn && turn.lucky === undefined ? learnedFrom(game.me?.past ?? []) : null;
  const mine = useHead(turn, active, me, learned, choice.skip, step, acting, who, room.board);
  /** Was right about this step, tonight or on an earlier night. */
  const ready = waking && !!game.me?.opened?.right && game.me.opened.step === step;
  // The pack may only learn this when its time is up, so it stays until dawn, like its words.
  const killed = turn ? turn.kill : killOf(game.me?.past ?? [], stage.night);
  const byChance = isTie(turn ? turn.votes : game.me?.past.flatMap((n) => (n.kind === 'pack' && n.night === stage.night ? [n.votes] : [])).at(-1));
  /** What a skill found out. When it was not confirmed the player only learns it now, so it stays until dawn too. */
  const found = turn ? [] : (game.me?.past ?? []).flatMap((n) => (n.kind === 'skill' && n.night === stage.night && FINDS.has(n.skill) ? [n] : []));
  const head = dawn ? t.compose : ready ? t.actSoon : waking ? t.closeEyes : mine;
  // What came of waking up, until that night is over.
  const woke = game.me?.past.some((n) => n.kind === 'skill' && n.skill === OPEN && n.night === stage.night) && (acting || waking || !game.me.opened?.right) ? game.me.opened : null;
  /** Only until the Werewolves close their eyes, and not while this player is choosing whom to kill. */
  const packStep = room.steps.indexOf('wolves');
  const knife = dawn || (step && room.steps.indexOf(step) > packStep) || (step === 'wolves' && (turn || stage.part === 'close')) ? null : (game.me?.knife ?? null);
  const marks = marksOf(turn, me);
  const { marks: guesses } = useMarks(game.at, me);
  /** Seats that can be picked, only on the phone of who acts. */
  const options = !canPick ? null : team ? team.seats : active?.pick ? active.seats : null;
  /** They blink until enough are picked. The pack can change its mind until time is up, so theirs go on. */
  const blinks = (seat: number) => {
    if (!options?.includes(seat)) return false;
    return team ? vote !== seat : !only && !filled && !choice.seats.includes(seat);
  };
  const roleOf = knownTo(game, me, lang, room.board);
  const looks = room.seats.map(({ seat }, i) => ({
    face: faceOf(room.seats[i]!, game.seats[i]!),
    ...withExit(goneTag(game.seats[seat - 1]!, lang), lookOf(seat, me, turn, marks.get(seat), choice.seats, active?.skill, game.me?.armed ?? null, t)),
    known: roleOf[seat],
    ...guessLook(guesses[seat], roleOf[seat], game.seats[seat - 1]!.role, lang, room.board),
    open: blinks(seat),
    lit: !!options?.includes(seat),
    dim: !!options && !options.includes(seat),
    ...(seat === me && game.me?.turned ? { label: dayTexts[lang].turned } : {}),
  }));

  // The pack's words stay in the middle until dawn, also after its step.
  const lines = turn ? turn.chat ?? [] : (game.me?.past ?? []).flatMap((n) => (n.kind === 'chat' && n.night === stage.night ? n.lines : []));
  const unsentLines = waiting.flatMap((m) => (m.type === 'chat' ? [m.text] : []));
  /** Everyone knows which step it is, so the button is there on every phone or on none. */
  const foot = step && acting && steps[step]!.confirm ? (
    <button type="button" disabled={!(canConfirm || canConfirmKill)} onClick={confirm} data-on={(killing ? killSent : sending) || finished || killSure || undefined} data-ready={canConfirm || canConfirmKill || undefined} className="btn-seat w-auto! min-w-[60%] btn-night">
      {!turn || onlyLook(turn) || turn.open ? t.wait : <Label sending={killing ? killSent : sending} done={finished || killSure} doneText={t.confirmed}>{failed ? t.retry : t.confirm}</Label>}
    </button>
  ) : null;

  return (
    <PhoneFrame night rose title={t.night(stage.night)} sub={step ? t.phase(who) : t.closeEyes}>
      <main className="flex flex-1 flex-col gap-2 px-5 pb-3" style={seatSize(room.seats.length, '11.5rem')}>
        <StatusLine live={live} waiting={waiting} error={error} note={note() ?? (hints || step ? tip() : undefined)} />
        <SeatColumns seats={looks} robot={robotSeat(room.seats)} onPick={tap} foot={foot}>
          {/* The same on every phone, whoever is acting. */}
          <div className={counting ? '' : 'invisible'}><Clock night left={left} most={dawn ? DAWN_COUNTDOWN : most} /></div>
          <h1 className="text-[22px]">{head}</h1>
          {dawn && hints && <ul className="flex flex-col gap-1.5 text-[15px] leading-snug break-keep">{t.nightTips.dawn.map((line) => <li key={line}>{line}</li>)}</ul>}
          {knife !== null && <strong className={`text-[17px] leading-snug text-balance ${knife ? 'text-[#f0708f]' : 'text-soft'}`}>{knife ? t.armed : t.unarmed}</strong>}
          {killed && !turn && <strong className="text-[17px] leading-snug text-balance text-[#f0708f]">{t.killTonight(killed, byChance)}</strong>}
          {found.map((n, i) => <strong key={i} className="text-[17px] leading-snug text-balance text-[#f0708f]">{skillLine(n, lang, room.board)}</strong>)}
          {woke && <strong className={`text-[17px] leading-snug text-balance ${woke.right ? 'text-[#6fe0a5]' : 'text-[#f0708f]'}`}>{woke.right ? t.openRight((roles[game.me!.cards[0]?.role ?? ''] ?? steps[woke.step]!).name[lang]) : t.ownWrong}</strong>}
          {/* Small on purpose, so that nobody reads it in passing. */}
          {!turn && game.me?.drawn.map((d, i) => <span key={i} className="text-[13px] text-[#a89eca]">{dayTexts[lang].drawn(skillLine(d, lang, room.board))}</span>)}
          {turn && <Middle turn={turn} team={team} solo={solo} single={single} active={active} me={me} vote={vote} sheriff={game.sheriff} choice={choice} used={turn.used} act={act} board={room.board} />}
          <ChatLines lines={lines} unsent={unsentLines} me={me} />
        </SeatColumns>
        {turn?.chat && <ChatBox key={me} id={`${here}:${game.at}`} label={turn.babies ? t.babyChat : t.packChat} open={live && left > 0} send={(line) => send({ type: 'chat', text: line })} />}
      </main>
    </PhoneFrame>
  );
}

/** Skills that tell the player something. */
const FINDS = new Set(['check', 'peek', 'mimic']);

/** Several seats got the most votes of the pack, so chance picked one of them. */
function isTie(votes: Record<number, number | null> = {}): boolean {
  const count = new Map<number, number>();
  for (const x of Object.values(votes)) if (x !== null) count.set(x, (count.get(x) ?? 0) + 1);
  const most = Math.max(0, ...count.values());
  return [...count.values()].filter((n) => n === most).length > 1;
}

/** Whom this wolf's side killed on that night, once its step is over. Undefined for everyone else. */
function killOf(past: PastNote[], night: number): number[] | undefined {
  const tonight = past.filter((n) => n.night === night);
  const pack = tonight.find((n) => n.kind === 'pack');
  if (pack) return pack.target === undefined ? undefined : pack.target === null ? [] : [pack.target];
  const alone = tonight.flatMap((n) => (n.kind === 'skill' && isKnife(n.skill) ? n.targets : []));
  return alone.length ? alone : undefined;
}

/** What the middle of the phone says, in one line. */
function useHead(turn: TurnView | null, active: SkillView | null, me: number, learned: { seat: number; role: string } | null, skipped: boolean, step: string | null, acting: boolean, who: string, board: string): string {
  const { lang, t } = useLang();
  if (!acting && step) return step === 'luckyNotice' ? t.allClose : t.whoClose(who);
  if (!turn) return t.closeEyes;
  if (turn.open) return t.closeEyes;
  if (turn.lucky !== undefined) return turn.lucky ? t.luckyYes : t.luckyNo;
  if (turn.feared === false) return t.notBlocked;
  if (turn.babies) return t.babyYes;
  if (turn.sealed) return turn.teammates ? t.packBlocked : t.blocked;
  if (turn.kill) return t.killTonight(turn.kill, isTie(turn.votes));
  if (turn.early) return t.noKnifeYet;
  if (turn.teammates) return t.skills.knife!.title;

  const checked = turn.used.find((u) => u.skill === 'check')?.targets[0];
  const result = turn.checked?.findLast((c) => c.seat === checked);
  if (result) return t.isRole(result.seat, resultName(result.result, t, lang, board));
  if (learned && turn.used.some((u) => u.skill === 'mimic')) return t.learnedRole(learned.seat, nameOn(learned.role, board, lang), learned.role in t.mimicGives);
  if (turn.dancing) return active?.skill === 'mask' ? t.skills.mask!.title : t.dancing(turn.dancing.seat, turn.dancing.yes);
  if (turn.exiled !== undefined) return turn.exiled ? t.isRole(turn.exiled.seat, resultName(turn.exiled.camp, t, lang, board)) : t.nobodyExiled;
  if (turn.worked) return t.eclipsed;
  if (skipped) return t.noPotion;
  const card = turn.used.length === 1 ? turn.used[0]!.choice : undefined;
  if (card && turn.used[0]!.skill === 'pickCard') {
    const role = nameOn(card, board, lang);
    const ask = t.skills[(active ?? turn.skills[0])?.skill ?? ''];
    return ask ? t.cardAsk(role, ask.title) : t.cardTonight(role);
  }
  if (step === 'poisoner' && !turn.skills.length && !turn.used.length) return t.usedUp(t.skills.poison!.button);
  const last = turn.used.at(-1);
  if (last && !turn.skills.length && t.did[last.skill]) return t.did[last.skill]!(last.targets);
  if (turn.knives !== undefined && (!active || (active.skill === 'save' && active.seats.length === 1))) {
    const { knives } = turn;
    if (!knives) return t.hitUnknown;
    if (!knives.length) return t.hitNobody;
    return knives.length === 1 && knives[0] === me ? t.hitYou : t.hitTonight(knives);
  }
  if (turn.gift !== undefined) return turn.gift ? t.giftAsk(t.gifts[turn.gift]!) : t.giftUsed;
  const words = t.skills[(active ?? turn.skills[0])?.skill ?? turn.used[0]?.skill ?? ''];
  if (words) return learned && !turn.votes && turn.skills.length && turn.skills[0]!.skill !== 'extraKnife' && turn.skills[0]!.skill !== 'knife' ? t.learnedAsk(nameOn(learned.role, board, lang), words.title) : words.title;
  if (!learned) return t.nothingToDo;
  return learned.role === 'witch' ? t.usedUp(t.skills.poison!.button) : t.nothingTonight;
}

function Middle({ turn, team, solo, single, active, me, vote, sheriff, choice, used, act, board }: {
  board: string;
  turn: TurnView;
  team: SkillView | undefined;
  solo: SkillView[];
  single: SkillView | null;
  active: SkillView | null;
  me: number;
  vote: number | null | undefined;
  sheriff: number | null;
  choice: Choice;
  used: TurnView['used'];
  act: Actions;
}) {
  const { lang, t } = useLang();
  const hints = useHints().on;
  const big = (label: string, value: string) => (
    <>
      <span className="text-sm">{label}</span>
      <strong className="text-2xl leading-tight">{value}</strong>
    </>
  );
  if (turn.open) return (
    <button type="button" data-glow onClick={act.open} className="btn-night flex min-h-24 min-w-32 flex-col items-center justify-center gap-1 rounded-2xl px-4 py-3 text-xl font-bold">
      <ClosedEye />
      {t.openEyes}
    </button>
  );
  if (turn.lucky !== undefined) return (
    <>
      {big(t.luckyGift, turn.lucky ? t.gifts[turn.lucky]! : t.none)}
      {turn.lucky && <span className="text-sm text-balance">{t.giftKeeps}</span>}
    </>
  );
  if (turn.babies) return big(t.babyOthers, turn.babies.filter((x) => x !== me).map(t.seatNo).join(t.list) || t.none);
  if (turn.sealed) return big('', t.skillOff);

  if (turn.early) return <span className="text-sm text-balance">{t.meetPack}</span>;

  if (turn.kill && !team) return null;
  const waits = turn.unsure?.length && !turn.unsure.includes(me) ? <span className="text-sm">{t.killWaits(turn.unsure)}</span> : null;
  if (team) {
    const slaughter = solo.find((k) => k.skill === 'slaughter');
    return (
      <>
        <PackVotes votes={turn.votes ?? {}} me={me} sheriff={sheriff} kill={turn.kill} />
        {waits}
        {vote === undefined && <span className="text-sm">{t.notPicked}</span>}
        {slaughter && !turn.kill && (
          <NightButton on={turn.picks.some((m) => m.skill === 'slaughter')} onClick={() => act.skill(slaughter)}>{t.slaughter}</NightButton>
        )}
        {turn.mist && !turn.kill && <span className="text-sm text-balance">{t.mistOn(turn.mist)}</span>}
        {!turn.kill && !turn.mist && <NightButton glow={vote === undefined} on={vote === null} onClick={act.voteNone}>{t.noKill}</NightButton>}
      </>
    );
  }

  const words = active && t.skills[active.skill];
  /** Nothing is chosen yet, so every button that can be tapped glows, like the seats. */
  const undecided = !active && !choice.skip;
  const chosen = choice.seats.length ? choice.seats.map(t.seatNo).join(t.list) : null;
  const potion = (skill: string, seat: number) => (skill === 'poison' ? t.poisonSeat(seat) : seat === me ? t.saveSelf : t.save(seat));
  /** What is chosen so far. The title says what became of it, so nothing is said twice. */
  const picked = () => {
    if (choice.skip || !solo.length) return null;
    if (turn.potions) return !active ? t.pickPotion : chosen ? potion(active.skill, choice.seats[0]!) : t.tapSeat;
    if (active?.skill === 'pickCard') return choice.option ? null : t.notPicked;
    return chosen ?? (words && !active.pick ? words.button : t.notPicked);
  };
  /** What follows once the Masked Wolf has looked for a dancer. */
  const masked = () => {
    const given = used.find((u) => u.skill === 'mask');
    if (given) return <span>{t.did.mask!(given.targets)}</span>;
    if (active?.skill !== 'mask') return null;
    return choice.seats[0] ? <strong className="text-xl">{t.maskTo(choice.seats[0])}</strong> : <span>{t.giveMask}</span>;
  };
  /** Both bottles always show, so an empty or useless one says why it cannot be used. */
  const bottle = (skill: 'save' | 'poison') => {
    const k = solo.find((x) => x.skill === skill);
    const name = t.skills[skill]!.button;
    if (k) return <NightButton key={skill} glow={undecided} on={active === k} onClick={() => act.skill(k)} tip={skill === 'poison' && hints ? t.nightTips.potion : undefined}>{name}</NightButton>;
    let why = t.cannotUse;
    if (used.length) why = t.onePerNight;
    else if (skill === 'save' && !turn.knives?.length) why = t.nobodyHit;
    else if (skill === 'save' && turn.knives?.includes(me)) why = t.notYourself;
    return <NightButton key={skill} on={false} disabled>{turn.potions![skill] ? t.notTonight(name, why) : t.usedUp(name)}</NightButton>;
  };
  /** The Treasure Master's card, when there is nothing to choose with it. */
  const card = used.length === 1 && used[0]!.skill === 'pickCard' && !solo.length ? t.cardGives[used[0]!.choice!] : undefined;
  return (
    <>
      {card && <span className="text-sm text-balance">{card}</span>}
      {active?.skill === 'pickCard' && <span className="text-sm text-balance">{turn.lastCard ? t.cardLast(nameOn(turn.lastCard, board, lang)) : t.cardFirst}</span>}
      {turn.potions && <span className="text-sm">{t.potions(turn.potions.save, turn.potions.poison)}</span>}
      {!turn.potions && active && active.pick > 1 && <span className="text-sm">{t.pickN(active.pick)}</span>}
      {turn.dancing && active?.skill === 'mask' && <strong className="text-2xl leading-tight">{t.dancing(turn.dancing.seat, turn.dancing.yes)}</strong>}
      {turn.gift && solo.length > 0 && <span className="text-sm text-balance">{t.giftLater}</span>}
      {turn.dreamt !== undefined && solo.length > 0 && <span className="text-sm text-balance">{used.some((k) => k.skill === 'pickCard') ? t.lastDream(turn.dreamt) : t.dreamt(turn.dreamt)}</span>}
      {turn.dancing ? masked() : picked() && <strong className="text-2xl leading-tight">{picked()}</strong>}
      {turn.potions ? (['save', 'poison'] as const).map(bottle) : !single && solo.map((k) => (
        <NightButton key={k.skill} glow={undecided} on={active === k} onClick={() => act.skill(k)}>{t.skills[k.skill]?.button ?? k.skill}</NightButton>
      ))}
      {active?.choices.map((c) => (
        <NightButton key={c} glow={choice.option === null} on={choice.option === c} onClick={() => act.option(c)}>{active.skill === 'pickCard' ? nameOn(c, board, lang) : t.gifts[c] ?? c}</NightButton>
      ))}
      {turn.potions && solo.length > 0 && <NightButton glow={undecided} on={choice.skip} onClick={act.noPotion}>{t.noPotion}</NightButton>}
      {turn.mist && !turn.kill && <span className="text-sm text-balance">{t.mistOn(turn.mist)}</span>}
      {turn.unsure && !turn.mist && <NightButton glow={!choice.skip && !choice.seats.length} on={choice.skip} onClick={act.noKnife}>{t.noKill}</NightButton>}
      {active && canCancel(active) && <NightButton on={false} disabled={!choice.seats.length} onClick={act.cancel}>{t.cancel}</NightButton>}
    </>
  );
}

/** `tip` is a smaller second line inside the button. */
function NightButton({ on, glow, disabled, onClick, tip, children }: { on: boolean; glow?: boolean; disabled?: boolean; onClick?: () => void; tip?: string; children: string }) {
  return (
    <button type="button" aria-label={tip && children} aria-description={tip} aria-pressed={on} disabled={disabled} onClick={onClick} data-on={on || undefined} data-glow={glow || undefined} className="btn-night min-h-11 min-w-[60%] rounded-lg px-3 py-1 text-[15px] font-bold">
      {children}{on && <Tick />}
      {tip && <span className="block text-[13px] leading-tight font-normal">{tip}</span>}
    </button>
  );
}

function ClosedEye() {
  return (
    <svg viewBox="0 0 48 28" aria-hidden="true" className="h-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
      <path d="M4 6c10 14 30 14 40 0M9 12l-4 6M19 16l-2 7M29 16l2 7M39 12l4 6" />
    </svg>
  );
}

/** What the pack or the Golden Babies wrote tonight, newest at the bottom and always in view. */
function ChatLines({ lines, unsent, me }: { lines: ChatText[]; unsent: string[]; me: number }) {
  const { lang, t } = useLang();
  // A line can show up in the chat a moment before the server confirms it, and must not be there twice.
  const arrived = lines.findLast((c) => c.seat === me)?.text;
  const pending = unsent[0]?.trim() === arrived ? unsent.slice(1) : unsent;
  if (!lines.length && !pending.length) return null;
  return (
    <div className="flex max-h-32 w-full flex-col-reverse overflow-y-auto rounded-xl bg-[#0b0a18]/75 px-3 py-2 text-left text-[15px] leading-snug">
      <div>
        {lines.map((c, i) => (
          <p key={i} className="wrap-anywhere"><strong className="text-[#f0a9bc]">{c.seat === me ? t.you : t.seatNo(c.seat)}</strong> {chatText(c, lang)}</p>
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
const onlyLook = (turn: TurnView) => turn.early || (turn.sealed && !turn.skills.length) || [turn.lucky, turn.feared, turn.exiled, turn.babies].some((x) => x !== undefined);

type Texts = ReturnType<typeof useLang>['t'];
type Lang = ReturnType<typeof useLang>['lang'];

const resultName = (result: string, t: Texts, lang: Lang, board: string) => (result === 'wolf' ? t.wolf : result === 'good' ? t.good : nameOn(result, board, lang));

/** Everyone knows who is out, so every phone shows it, also under whatever else that seat shows. */
function withExit(gone: string | null, look: SeatLook): SeatLook {
  if (!gone) return look;
  return look.tone === 'night' ? { ...look, tone: 'nightOut', tag: gone } : { ...look, out: true };
}

/** Who somebody is stands on top of the seat, so it is not in the words here. */
function lookOf(seat: number, me: number, turn: TurnView | null, mark: string | undefined, picks: number[], skill: string | undefined, armed: number[] | null, t: Texts): SeatLook {
  const mine = seat === me;
  const you = mine ? t.you : '';
  const look = (tone: SeatLook['tone'], tag: string): SeatLook => ({ seat, mine, tone, tag });
  if (!turn) return look('night', you);
  if (picks.includes(seat)) return { ...look('nightPicked', t.picked), mark: skill && <SkillMark skill={skill} /> };
  if (mark === 'mimic') return look('nightPicked', you);
  if (mark === 'peek' && turn.dancing) return look('nightPicked', turn.dancing.yes ? t.inPool : t.notInPool);
  if (mark && t.marks[mark]) return { ...look('nightPicked', t.marks[mark]), mark: <SkillMark skill={mark} /> };
  const seen = turn.checked?.findLast((c) => c.seat === seat);
  if (seen) return look(seen.result === 'wolf' || roles[seen.result]?.camp === 'wolf' ? 'nightWolf' : 'nightGood', you);
  if (Object.values(turn.votes ?? {}).includes(seat)) return { ...look(turn.votes![me] === seat ? 'nightPicked' : 'nightHit', t.kill), mark: <SkillMark skill="knife" /> };
  if (turn.teammates?.includes(seat)) return look('nightWolf', you);
  // Known to the pack, but not one of it yet.
  if (turn.packRoles?.[seat]) return look('nightWolf', you);
  if (turn.babies?.includes(seat)) return look('nightGold', you);
  if (turn.knives?.includes(seat)) return look('nightHit', you || t.hit);
  if (turn.exiled?.seat === seat) return look(turn.exiled.camp === 'wolf' ? 'nightWolf' : 'nightGood', you);
  if (armed?.includes(seat)) return look('nightWolf', you);
  return look('night', you);
}
