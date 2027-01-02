import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { findBoard, nameOn, type Board } from '../../shared/boards.ts';
import { DAY_KINDS, kindOf, LAST_DAY, leftIn, NOTE_MAX, partsFrom, ROLE_SKILLS, SEES_CAMP, SKILLS, timeOf, type DayKind, type Part } from '../../shared/fill.ts';
import type { Review, ReviewEvent } from '../../shared/review.ts';
import { fetchReview, mayFill, saveFill } from '../api.ts';
import { useLang } from '../i18n.tsx';
import { manualTexts } from '../manual-text.ts';
import { lineOf } from '../review-lines.ts';
import { headOfReview, isWolf, reviewTexts, roleNames } from '../review-text.ts';
import { Loading, Notice, PhoneFrame, Sheet } from '../ui.tsx';

type Seats = number[];
/** What the sheet is about: a new or a stored entry. */
interface Editing { part: Part; kind: string; by?: number; at: number | null }
const same = (a: Part, b: Part) => a.time === b.time && a.n === b.n;
const when = ({ time, n }: Part) => (time === 'night' ? { night: n } : { day: n });

/** The host writes down what happened after the site stopped. */
export function FillPage() {
  const id = useParams().id!;
  const { lang, t: common } = useLang();
  const t = manualTexts[lang];
  const [review, setReview] = useState<Review | 'closed' | 'offline' | null>(null);
  useEffect(() => {
    let left = false;
    void Promise.all([fetchReview(id), mayFill(id)]).then(([r, may]) => {
      if (!left) setReview(r === 'offline' || may === 'offline' ? 'offline' : r?.manual && may ? r : 'closed');
    });
    return () => { left = true; };
  }, [id]);
  if (review === null) return <Loading />;
  if (review === 'offline') return <Notice text={common.offlineError}><button type="button" onClick={() => location.reload()} className="btn btn-gold">{common.retry}</button></Notice>;
  if (review === 'closed') return <Notice text={t.fillClosed}><p>{t.fillClosedText}</p><Link to={`/g/${id}`} className="btn btn-gold flex items-center">{t.seeReview}</Link></Notice>;
  return <Fill id={id} review={review} />;
}

function Fill({ id, review }: { id: string; review: Review }) {
  const { lang, t: common } = useLang();
  const t = manualTexts[lang];
  const board = findBoard(review.board)!;
  const { day, out, until } = review.manual!;
  const [entries, setEntries] = useState(() => review.events.filter((e) => e.added));
  const [last, setLast] = useState(() => Math.max(day + 1, ...entries.map((e) => timeOf(e).n)));
  const parts = partsFrom(day, last, board);
  const [shown, setShown] = useState<Part>(parts[0]!);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle');
  /** One request at a time, and always the newest list, so that a slow one never overwrites a later one. */
  const queue = useRef<{ busy: boolean; next: ReviewEvent[] | null }>({ busy: false, next: null });

  const store = async (list: ReviewEvent[]) => {
    const q = queue.current;
    q.next = list;
    if (q.busy) return;
    q.busy = true;
    setState('saving');
    let ok = true;
    while (ok && q.next) {
      const sent = q.next;
      q.next = null;
      ok = await saveFill(id, sent);
    }
    q.busy = false;
    setState(ok ? 'saved' : 'failed');
  };
  const change = (at: number | null, e: ReviewEvent | null) => {
    const list = at === null ? [...entries, e!] : e ? entries.map((x, i) => (i === at ? e : x)) : entries.filter((_, i) => i !== at);
    // A vote after another one on the same day is the second round.
    const rounds = new Map<number, number>();
    const numbered = list.map((x) => {
      if (x.type !== 'exileVote') return x;
      const n = (rounds.get(x.day!) ?? 0) + 1;
      rounds.set(x.day!, n);
      return { ...x, round: Math.min(n, 2) };
    });
    setEntries(numbered);
    setEditing(null);
    void store(numbered);
  };

  const place = parts.findIndex((p) => same(p, shown));
  /** Who had left before this night or day. What is written down for the morning counts from the morning on. */
  const gone = new Set([...out, ...leftIn(entries.filter((e) => parts.findIndex((p) => same(p, timeOf(e))) < place))]);
  const here = entries.map((e, at) => ({ e, at })).filter(({ e }) => same(timeOf(e), shown));
  const recorded = review.events.filter((e) => !e.added && e.day === shown.n && shown.time === 'day');
  const partName = ({ time, n }: Part) => reviewTexts[lang][time](n);
  const text = (e: ReviewEvent) => { const { text: words } = lineOf({ ...e, added: true }, review, lang); return words; };
  const { result } = headOfReview(review, lang);

  /** One line for each skill that a player still in the game could have used. */
  const skillRows = review.players.flatMap(({ seat, roles }) => [...new Set(roles)].flatMap((role) => (ROLE_SKILLS[role] ?? []).map((kind) => ({ seat, role, kind }))))
    .filter(({ seat, kind }) => {
      const spec = SKILLS[kind]!;
      if (!!spec.day !== (shown.time === 'day')) return false;
      if (here.some(({ e }) => e.type === kind && e.by === seat)) return true;
      return !gone.has(seat) && !(spec.first && shown.n > 1 && !board.guess) && !(spec.later && shown.n < 2);
    });
  const taken = new Set<number>();
  const rows = skillRows.map((row) => {
    const found = here.find(({ e, at }) => !taken.has(at) && e.type === row.kind && e.by === row.seat);
    if (found) taken.add(found.at);
    return { ...row, found };
  });
  const pack = here.find(({ e }) => e.type === 'packKnife');
  if (pack) taken.add(pack.at);
  const rest = here.filter(({ at }) => !taken.has(at));
  const kinds = (Object.keys(DAY_KINDS) as DayKind[]).filter((kind) => {
    const spec: { fields: string; needs?: readonly string[]; once?: true } = DAY_KINDS[kind];
    if (shown.time === 'night') return kind === 'note';
    if (spec.needs && !spec.needs.some((r) => board.roles[r])) return false;
    if (kind === 'sheriffElected' && board.guess) return false;
    return !spec.once || ![...recorded, ...here.map(({ e }) => e)].some((e) => kindOf(e.type) === kind);
  });
  const skillName = (kind: string) => (kind === 'packKnife' ? t.wolves : t.skills[kind] ?? common.skills[kind]?.button ?? kind);
  const nameOf = ({ e }: { e: ReviewEvent }) => {
    const kind = kindOf(e.type);
    return kind in DAY_KINDS ? t.kinds[kind as DayKind] : `${common.seatNo(e.by as number)} ${skillName(kind)}`;
  };
  const next = partsFrom(day, last + 1, board)[parts.length];

  return (
    <PhoneFrame rose title={t.fill} sub={`${findBoard(review.board)!.name[lang]} · ${result}`} action={<Link to={`/g/${id}`} className="flex min-h-11 items-center px-2 font-bold text-gold">{t.seeReview}</Link>}>
      <meta name="robots" content="noindex" />
      <main className="flex flex-1 flex-col gap-3 px-5 pb-6">
        <p className="over-rose text-sm">{t.fillAbout}{lang === 'zh' ? '' : ' '}{t.fillUntil(new Date(until).toLocaleString(lang === 'zh' ? 'zh-CN' : 'en-SG', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }))}{lang === 'zh' ? '。' : '.'}</p>
        <nav className="flex gap-2 overflow-x-auto pb-1">
          {parts.map((p) => <button key={partName(p)} type="button" aria-pressed={same(p, shown)} onClick={() => setShown(p)} className={`min-h-11 flex-none rounded-full px-4 text-sm font-bold ${same(p, shown) ? 'bg-gold text-ink' : 'glass'}`}>{partName(p)}</button>)}
          {next && last < LAST_DAY && <button type="button" onClick={() => { setLast(last + 1); setShown(next); }} className="glass min-h-11 flex-none rounded-full px-4 text-sm font-bold text-gold">＋ {t.addPart[next.time](next.n)}</button>}
        </nav>
        {same(shown, parts[0]!) && <p className="over-rose text-sm text-soft">{t.recordedDay}</p>}
        {(shown.time === 'night' || rows.length > 0) && (
          <ul className="frost px-4">
            {shown.time === 'night' && <Row name={t.wolves} value={pack && text(pack.e)} onClick={() => setEditing({ part: shown, kind: 'packKnife', at: pack?.at ?? null })} />}
            {rows.map(({ seat, role, kind, found }) => (
              <Row key={`${seat} ${role} ${kind}`} name={`${common.seatNo(seat)} ${nameOn(role, board.id, lang)} · ${skillName(kind)}`} value={found && text(found.e)} onClick={() => setEditing({ part: shown, kind, by: seat, at: found?.at ?? null })} />
            ))}
          </ul>
        )}
        {rest.length > 0 && <ul className="frost px-4">{rest.map((x) => <Row key={x.at} name={nameOf(x)} value={text(x.e)} onClick={() => setEditing({ part: shown, kind: kindOf(x.e.type), by: x.e.by as number | undefined, at: x.at })} />)}</ul>}
        <section>
          <h2 className="over-rose mb-2 text-base">{t.add}</h2>
          <div className="flex flex-wrap gap-2">
            {kinds.map((kind) => <button key={kind} type="button" onClick={() => setEditing({ part: shown, kind, at: null })} className="glass min-h-11 rounded-full px-4 text-sm font-bold">{t.kinds[kind]}</button>)}
            <button type="button" onClick={() => setEditing({ part: shown, kind: 'other', at: null })} className="glass min-h-11 rounded-full px-4 text-sm font-bold">{t.otherSkill}</button>
          </div>
        </section>
        <div className="flex-1" />
        <div className="sticky bottom-0 -mx-5 flex items-center justify-between gap-3 bg-night/90 px-5 py-3">
          <span role="status" className="text-sm font-bold">{state === 'saving' ? common.saving : state === 'saved' ? `${common.saved} ✓` : state === 'failed' ? t.failed : ''}</span>
          {state === 'failed'
            ? <button type="button" onClick={() => void store(entries)} className="btn btn-gold">{common.retry}</button>
            : <Link to={`/g/${id}`} className="btn btn-gold flex items-center">{t.seeReview}</Link>}
        </div>
      </main>
      {editing && (
        <Editor key={`${editing.kind} ${editing.at}`} editing={editing} entry={editing.at === null ? undefined : entries[editing.at]} review={review} board={board} gone={gone} skillName={skillName}
          onClose={() => setEditing(null)} onSave={(e) => change(editing.at, e)} onRemove={() => change(editing.at, null)} />
      )}
    </PhoneFrame>
  );
}

function Row({ name, value, onClick }: { name: string; value?: string; onClick: () => void }) {
  const { lang } = useLang();
  return (
    <li className="border-b border-rule last:border-0">
      <button type="button" onClick={onClick} className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left">
        <span className="min-w-0">{name}</span>
        <span className={`max-w-[55%] flex-none text-right wrap-anywhere ${value ? 'font-bold text-gold' : 'text-sm text-soft'}`}>{value || manualTexts[lang].empty} ›</span>
      </button>
    </li>
  );
}

/** Asks for one entry. */
function Editor({ editing, entry, review, board, gone, skillName, onClose, onSave, onRemove }: {
  editing: Editing;
  entry: ReviewEvent | undefined;
  review: Review;
  board: Board;
  gone: ReadonlySet<number>;
  skillName: (kind: string) => string;
  onClose: () => void;
  onSave: (e: ReviewEvent) => void;
  onRemove: () => void;
}) {
  const { lang, t: common } = useLang();
  const t = manualTexts[lang];
  const { part } = editing;
  const [kind, setKind] = useState<string | null>(editing.kind === 'other' ? null : editing.kind);
  const [by, setBy] = useState<number | null>((entry?.by as number | undefined) ?? editing.by ?? null);
  const [targets, setTargets] = useState<Seats>(() => (entry ? targetsOf(entry) : []));
  /** Nobody: no kill, nobody exiled, or the badge torn up. */
  const [none, setNone] = useState(!!entry && (entry.type === 'noExile' || entry.type === 'badgeTorn' || (entry.type === 'packKnife' && entry.target === null) || (entry.type === 'nightDeaths' && !targetsOf(entry).length)));
  const [choice, setChoice] = useState<string | null>((entry?.choice as string | undefined) ?? (entry?.result as string | undefined) ?? (entry?.type === 'duel' ? (entry.hit ? 'hit' : 'miss') : null));
  const [votes, setVotes] = useState<Record<string, number | null>>((entry?.votes as Record<string, number | null> | undefined) ?? {});
  const [voteFor, setVoteFor] = useState<number | null | undefined>(undefined);
  const [note, setNote] = useState((entry?.text as string | undefined) ?? '');

  const grid = (label: string, picked: Seats, onPick: (seat: number) => void, tags?: (seat: number) => string | undefined) => (
    <SeatGrid label={label} review={review} gone={gone} picked={picked} onPick={onPick} tags={tags} />
  );
  const chips = (label: string, list: [string, string][], picked: string | null, onPick: (id: string) => void) => (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-sm font-bold">{label}</p>
      <div className="flex flex-wrap gap-2">
        {list.map(([id, name]) => <button key={id} type="button" aria-pressed={picked === id} onClick={() => onPick(id)} className={`min-h-11 rounded-full border-[1.5px] px-4 text-sm font-bold ${picked === id ? 'border-gold bg-gold text-ink' : 'border-rule'}`}>{name}</button>)}
      </div>
    </div>
  );
  const toggle = (list: Seats, seat: number, most: number) => (list.includes(seat) ? list.filter((x) => x !== seat) : most === 1 ? [seat] : list.length < most ? [...list, seat] : list);
  const nobody = (label: string) => <button type="button" aria-pressed={none} onClick={() => { setNone(!none); setTargets([]); }} className={`btn ${none ? 'btn-gold' : 'btn-line'}`}>{label}</button>;
  const pickTargets = (most: number) => (seat: number) => { setNone(false); setTargets(toggle(targets, seat, most)); };

  const spec = kind !== null ? SKILLS[kind] : undefined;
  const fields = kind !== null && kind in DAY_KINDS ? DAY_KINDS[kind as DayKind].fields : null;
  const asksBy = editing.by === undefined && !!spec && kind !== 'packKnife';
  const players = review.players.length;

  /** The entry as it stands, or null while something is missing. */
  const made = (): ReviewEvent | null => {
    const base = (type: string, rest: object): ReviewEvent => ({ type, public: !spec && part.time === 'day', ...when(part), ...rest });
    if (kind === null) return null;
    if (kind === 'packKnife') return none || targets.length ? base(kind, { votes: {}, target: none ? null : targets[0] }) : null;
    if (spec) {
      if (by === null || targets.length !== spec.pick || (spec.choices && spec.choices !== 'camp' && choice === null)) return null;
      return base(kind, { by, targets, ...(choice !== null && { [spec.choices === 'camp' ? 'result' : 'choice']: choice }) });
    }
    switch (fields) {
      case 'text': return note.trim() ? base(kind, { text: note.trim() }) : null;
      case 'votes': return Object.keys(votes).length ? base(kind, { round: entry?.round ?? 1, votes }) : null;
      case 'seat': return kind === 'exiled' && none ? base('noExile', {}) : targets.length ? base(kind, { seat: targets[0] }) : null;
      case 'seats': return targets.length || (kind === 'nightDeaths' && none) ? base(kind, { seats: targets.toSorted((a, b) => a - b) }) : null;
      case 'seatTargets': return by !== null && targets.length ? base(kind, { seat: by, targets }) : null;
      case 'byTarget':
        if (by === null) return null;
        if (kind === 'badgePassed' && none) return base('badgeTorn', { by });
        if (!targets.length || (kind === 'duel' && choice === null)) return null;
        return base(kind, { by, target: targets[0], ...(kind === 'duel' && { hit: choice === 'hit' }) });
      default: return null;
    }
  };
  const ready = made();

  const title = kind === null ? t.otherSkill : kind in DAY_KINDS ? t.kinds[kind as DayKind] : `${editing.by !== undefined ? `${common.seatNo(editing.by)} ` : ''}${skillName(kind)}`;
  const body = (): ReactNode => {
    if (kind === null) {
      const list = Object.keys(SKILLS).filter((k) => k !== 'packKnife' && !!SKILLS[k]!.day === (part.time === 'day'));
      return <><p className="text-sm text-soft">{t.otherSkillText}</p>{chips(t.whichSkill, list.map((k) => [k, skillName(k)]), null, (k) => { setKind(k); setChoice(null); })}</>;
    }
    if (kind === 'packKnife') return <>{grid(t.toWhom(1), targets, pickTargets(1))}{nobody(t.noKill)}</>;
    if (spec) {
      const mine = by === null ? [] : review.players[by - 1]!.roles;
      const cards = Object.keys(board.roles).map((r): [string, string] => [r, nameOn(r, board.id, lang)]);
      const gifts = Object.entries(common.gifts);
      // Only some checks show a side, but whoever learned the skill may see either.
      const camp = spec.choices === 'camp' && (!mine.length || !mine.some((r) => ROLE_SKILLS[r]?.includes('check')) || mine.some((r) => SEES_CAMP.includes(r)));
      return (
        <>
          {asksBy && grid(t.whoDid, by === null ? [] : [by], setBy)}
          {spec.pick > 0 ? grid(t.toWhom(spec.pick), targets, pickTargets(spec.pick)) : !spec.choices && <p>{t.use}</p>}
          {spec.choices === 'gift' && chips(t.which, gifts, choice, setChoice)}
          {spec.choices === 'card' && chips(t.which, cards, choice, setChoice)}
          {camp && chips(t.result, [['good', reviewTexts[lang].good], ['wolf', reviewTexts[lang].wolf]], choice, (x) => setChoice(choice === x ? null : x))}
        </>
      );
    }
    switch (fields) {
      case 'text': return <label className="block text-sm">{t.noteHint}<input autoFocus className="field mt-1" maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} /></label>;
      case 'seat': return <>{grid(t.kinds[kind as DayKind], targets, pickTargets(1))}{kind === 'exiled' && nobody(t.nobodyOut)}</>;
      case 'seats': return <>{grid(t.kinds[kind as DayKind], targets, pickTargets(players))}{kind === 'nightDeaths' && nobody(t.quiet)}</>;
      case 'seatTargets': return <>{grid(t.whoDid, by === null ? [] : [by], setBy)}{grid(t.toWhom(1), targets, pickTargets(players))}</>;
      case 'byTarget': return (
        <>
          {grid(t.whoDid, by === null ? [] : [by], setBy)}
          {grid(t.toWhom(1), targets, pickTargets(1))}
          {kind === 'badgePassed' && nobody(t.tear)}
          {kind === 'duel' && chips(t.which, [['hit', t.hit], ['miss', t.miss]], choice, setChoice)}
        </>
      );
      case 'votes': return (
        <>
          <p className="text-sm text-soft">{t.voteHint}</p>
          {grid(t.voteFor, typeof voteFor === 'number' ? [voteFor] : [], setVoteFor)}
          <button type="button" aria-pressed={voteFor === null} onClick={() => setVoteFor(null)} className={`btn ${voteFor === null ? 'btn-gold' : 'btn-line'}`}>{t.abstain}</button>
          {voteFor !== undefined && grid(t.voters, Object.keys(votes).filter((x) => votes[x] === voteFor).map(Number), (seat) => {
            const { [seat]: was, ...others } = votes;
            setVotes(was === voteFor ? others : { ...votes, [seat]: voteFor });
          }, (seat) => (votes[seat] === undefined ? undefined : votes[seat] === null ? t.abstain : `→ ${votes[seat]}`))}
        </>
      );
      default: return null;
    }
  };

  return (
    <Sheet onClose={onClose}>
      <h2 className="text-xl">{title}</h2>
      {body()}
      <div className="sticky -bottom-5 -mx-5 -mb-5 grid grid-cols-2 gap-3 bg-night/95 p-5 pt-3">
        {entry ? <button type="button" className="btn btn-line" onClick={onRemove}>{t.remove}</button> : <button type="button" className="btn btn-line" onClick={onClose}>{common.cancel}</button>}
        <button type="button" disabled={!ready} className="btn btn-gold" onClick={() => onSave(ready!)}>{t.save}</button>
      </div>
    </Sheet>
  );
}

const targetsOf = (e: ReviewEvent): Seats =>
  (e.targets ?? e.seats ?? (typeof e.target === 'number' ? [e.target] : typeof e.seat === 'number' ? [e.seat] : [])) as Seats;

/** Every player, with the role that is no secret any more. Whoever had left can still be picked: the host knows best. */
function SeatGrid({ label, review, gone, picked, onPick, tags }: { label: string; review: Review; gone: ReadonlySet<number>; picked: Seats; onPick: (seat: number) => void; tags?: (seat: number) => string | undefined }) {
  const { lang, t } = useLang();
  return (
    <div role="group" aria-label={label}>
      <p className="mb-2 text-sm font-bold">{label}</p>
      <div className="grid grid-cols-4 gap-2">
        {review.players.map(({ seat, roles }) => {
          const on = picked.includes(seat);
          return (
            <button key={seat} type="button" aria-pressed={on} aria-label={t.seatNo(seat)} onClick={() => onPick(seat)}
              className={`flex min-h-13 flex-col items-center justify-center rounded-xl border-[1.5px] px-0.5 leading-tight ${on ? 'border-gold bg-gold text-ink' : `border-rule ${gone.has(seat) ? 'opacity-50' : ''}`}`}>
              <strong className="text-lg tabular-nums">{seat}</strong>
              <span className={`max-w-full truncate text-[11px] ${!on && isWolf(roles) ? 'text-wolf' : ''}`}>{tags?.(seat) ?? (gone.has(seat) ? manualTexts[lang].out : roleNames(roles, lang, review.board))}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
