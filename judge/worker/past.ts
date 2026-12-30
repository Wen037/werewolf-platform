import type { GameState, Seat } from '../engine/src/index.ts';
import type { PastNote, TurnView } from '../shared/protocol.ts';
import { turnOf, type ChatLine } from './night.ts';

/** What the phones showed in a step that has ended. The engine's log does not keep it. */
export type Seen = Record<Seat, (PastNote & { at: number })[]>;

/** Writes down what each player is being shown now, just before the step ends. `kill`: whom the pack attacks, null for nobody. */
export function remember(seen: Seen, s: GameState, chat: ChatLine[], kill?: Seat | null): Seen {
  const next = { ...seen };
  for (const { seat } of s.players) {
    const turn = turnOf(s, seat, chat);
    const notes = turn ? notesOf(turn, kill) : [];
    if (notes.length) next[seat] = [...(next[seat] ?? []), ...notes.map((n) => ({ ...n, night: s.round, at: s.log.length }))];
  }
  return next;
}

type NewNote = PastNote extends infer N ? (N extends PastNote ? Omit<N, 'night'> : never) : never;

/** Only from the player's own view, so it can never say more than they were told at the time. */
function notesOf(turn: TurnView, kill?: Seat | null): NewNote[] {
  const notes: NewNote[] = turn.sealed ? [{ kind: 'sealed', pack: turn.teammates !== undefined, ...(turn.packRoles && { roles: turn.packRoles }) }] : [];
  if (turn.chat?.length) notes.push({ kind: 'chat', pack: !turn.babies, lines: turn.chat });
  if (turn.sealed) return notes;
  if (turn.babies) notes.push({ kind: 'babies', seats: turn.babies });
  if (turn.teammates) notes.push({ kind: 'pack', mates: turn.teammates, roles: turn.packRoles, votes: turn.votes ?? {}, ...(kill !== undefined && { target: kill }) });
  if (turn.knives) notes.push({ kind: 'hit', seats: turn.knives });
  if (turn.feared === false) notes.push({ kind: 'notFeared' });
  if (turn.lucky) notes.push({ kind: 'lucky', gift: turn.lucky });
  if (turn.exiled) notes.push({ kind: 'exiled', ...turn.exiled });
  // What the server picks for a player is written down as theirs.
  const own = turn.skills.find((k) => !k.team && !k.required && k.skill !== 'slaughter');
  if (own && !turn.used.length) notes.push({ kind: 'idle', skill: own.skill });
  return notes;
}

/** Everything a player did and was told on earlier turns, in order. For that player only. */
export function pastOf(s: GameState, seen: Seen, seat: Seat): PastNote[] {
  const skills = s.log.flatMap((e, at): (PastNote & { at: number })[] => {
    // Whether a turned player really joined the wolves, and that a guard sent the poison back, are only for the review.
    if (e.public || e.by !== seat || e.night === undefined || ['converted', 'bounced'].includes(e.type)) return [];
    // The Masked Man is not told that he was hurt, and everyone sees who stays in after a vote.
    if (['wounded', 'maskedStand'].includes(e.type)) return [];
    // The Eclipse Consort learns the next night that a skill bounced back.
    if (e.type === 'mirrored' && e.night === s.round) return [];
    const targets = (e.targets as Seat[] | undefined) ?? (typeof e.target === 'number' ? [e.target] : []);
    const result = typeof e.result === 'string' || typeof e.result === 'boolean' ? { result: e.result } : {};
    return [{ kind: 'skill', night: e.night, skill: e.type, targets, ...result, ...(typeof e.choice === 'string' ? { choice: e.choice } : {}), at }];
  });
  // What was shown first, then what the player did about it.
  const order = (n: PastNote & { at: number }) => [n.night, n.kind === 'chat' ? 2 : n.kind === 'skill' || n.kind === 'idle' ? 1 : 0, n.at] as const;
  return [...skills, ...(seen[seat] ?? [])]
    .sort((a, b) => {
      const [x, y] = [order(a), order(b)];
      return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
    })
    .map(({ at: _at, ...note }) => note);
}
