import type { ClientMessage, Move, PastNote, SkillView, TurnView } from '../../shared/protocol.ts';

export const isKnife = (skill: string) => skill === 'knife' || skill === 'extraKnife';
/** Several seats at once, or a kill. Anything else is taken back with a second tap on the seat. */
export const canCancel = (k: SkillView) => k.pick > 1 || isKnife(k.skill);

/** What the server has, and what is on its way there. */
export const picksNow = (picks: Move[], waiting: ClientMessage[]): Move[] =>
  waiting.reduce((now, m) => {
    if (m.type === 'choose') return [...now.filter((x) => x.skill !== m.skill), m];
    return m.type === 'takeBack' ? now.filter((x) => m.skill !== undefined && x.skill !== m.skill) : now;
  }, picks);

/** Several seats got the most votes of the pack, so chance picked one of them. */
export function isTie(votes: Record<number, number | null> = {}): boolean {
  const count = new Map<number, number>();
  for (const x of Object.values(votes)) if (x !== null) count.set(x, (count.get(x) ?? 0) + 1);
  const most = Math.max(0, ...count.values());
  return [...count.values()].filter((n) => n === most).length > 1;
}

/** Whom this wolf's side killed on that night, once its step is over. Undefined for everyone else. */
export function killOf(past: PastNote[], night: number): number[] | undefined {
  const tonight = past.filter((n) => n.night === night);
  const pack = tonight.find((n) => n.kind === 'pack');
  if (pack) return pack.target === undefined ? undefined : pack.target === null ? [] : [pack.target];
  const alone = tonight.flatMap((n) => (n.kind === 'skill' && isKnife(n.skill) ? n.targets : []));
  return alone.length ? alone : undefined;
}

/** There is something to read and nothing to choose. */
export const onlyLook = (turn: TurnView) => turn.early || (turn.sealed && !turn.skills.length) || [turn.lucky, turn.feared, turn.exiled, turn.babies].some((x) => x !== undefined);
