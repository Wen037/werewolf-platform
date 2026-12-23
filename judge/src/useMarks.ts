import { useState } from 'react';

const KEY = 'marks';
type Marks = Record<number, string>;

/** Who a player thinks the others are. It stays on this phone: nobody else needs it, not even the server. */
export function useMarks(at: string, seat: number): { marks: Marks; mark: (seat: number, role: string | null) => void } {
  // Marks belong to one deal, which `at` starts with. In a test room every seat has its own.
  const game = `${at.split(':')[0]}:${seat}`;
  const [all, setAll] = useState(read);
  const marks = all[game] ?? {};
  const mark = (target: number, role: string | null) => {
    const { [target]: _old, ...rest } = marks;
    const deal = game.split(':')[0]!;
    const same = Object.fromEntries(Object.entries(read()).filter(([key]) => key.startsWith(`${deal}:`)));
    const next = { ...same, [game]: role ? { ...rest, [target]: role } : rest };
    localStorage.setItem(KEY, JSON.stringify(next));
    setAll(next);
  };
  return { marks, mark };
}

function read(): Record<string, Marks> {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Marks> | null) ?? {};
  } catch {
    return {};
  }
}
