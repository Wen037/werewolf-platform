import type { ReactNode } from 'react';
import { artOf } from '../art.ts';
import type { TurnView } from '../../shared/protocol.ts';

const bottle = (liquid: string) => (
  <>
    <path d="M9 2h6v2h-1v5l4.5 8.5A3 3 0 0 1 16 22H8a3 3 0 0 1-2.5-4.5L10 9V4H9z" fill="#e9e4f7" />
    <path d="M9.2 13h5.6l2.2 5.2A1.6 1.6 0 0 1 15.5 20.5h-7A1.6 1.6 0 0 1 7 18.2z" fill={liquid} />
  </>
);
const knife = <path d="M20 2C12 5 8 10 7 15l3 2c5-3 9-8 10-15zM6 15.5 9.5 18 6 22.5 2.5 20z" fill="#f0a9bc" />;
const shield = <path d="M12 2 4 5v7c0 5 3.5 8.5 8 10 4.5-1.5 8-5 8-10V5z" fill="#9cc9ee" />;
const paw = <path d="M5 3c2 6 2 12 0 18 3-5 4-12 3-18zm6 0c2 6 2 12 0 18 3-5 4-12 3-18zm6 0c2 6 2 12 0 18 3-5 4-12 3-18z" fill="#f0a9bc" />;
const eye = <path d="M12 5C6.5 5 3 9 1.5 12 3 15 6.5 19 12 19s9-4 10.5-7C21 9 17.5 5 12 5zm0 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z" fill="#9cc9ee" fillRule="evenodd" />;

/** Pictures for skills used on a seat, named as in the engine. */
const pictures: Record<string, ReactNode> = {
  poison: bottle('#35c46a'),
  save: bottle('#e0344f'),
  knife,
  extraKnife: knife,
  guard: shield,
  cloak: shield,
  bite: paw,
  convert: paw,
  charm: <path d="M12 21C5 15 2 12 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 4-3 7-10 13z" fill="#ef6f9b" />,
  fear: <path d="M12 2a8 8 0 0 0-8 8v12l3-2.5L9.5 22l2.5-2.5 2.5 2.5 2.5-2.5 3 2.5V10a8 8 0 0 0-8-8zM9 8a1.7 2 0 1 1 0 4 1.7 2 0 0 1 0-4zm6 0a1.7 2 0 1 1 0 4 1.7 2 0 0 1 0-4z" fill="#c3b5f2" fillRule="evenodd" />,
  swap: <path d="M7 3 2 8l5 5v-3.5h12v-3H7zm10 8v3.5H5v3h12V21l5-5z" fill="#f4b544" />,
  worship: <path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 7L12 17.6 5.8 21.1l1.4-7L2 9.3l7-.8z" fill="#f4b544" />,
  gift: <path d="M3 8h8v4H3zm10 0h8v4h-8zM4 13.5h7V22H4zm9 0h7V22h-7zM12 7C9 7 6 6 7 3.5S11 3 12 7c1-4 4-6 5-3.5S15 7 12 7z" fill="#f4b544" />,
  dance: <path d="M9 3v11.2A4 4 0 1 0 11 18V7l8-2v7.2A4 4 0 1 0 21 16V1z" fill="#c3b5f2" />,
  mask: <path d="M2 7c6-2 14-2 20 0 0 7-3 11-6.5 11-2 0-2.5-2.5-3.5-2.5S10.5 18 8.5 18C5 18 2 14 2 7zm4 3c1 2 3 2.5 4.5 1.5C10 9.5 8 9 6 10zm12 0c-2-1-4-.5-4.5 1.5C15 12.5 17 12 18 10z" fill="#c3b5f2" fillRule="evenodd" />,
  check: eye,
  peek: eye,
  mimic: <path d="M3 3h12v4H7v8H3zm6 6h12v12H9z" fill="#c3b5f2" />,
  hunt: <path d="M11 1h2v3a8 8 0 0 1 7 7h3v2h-3a8 8 0 0 1-7 7v3h-2v-3a8 8 0 0 1-7-7H1v-2h3a8 8 0 0 1 7-7zm1 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4z" fill="#f0a9bc" fillRule="evenodd" />,
};

export function SkillMark({ skill }: { skill: string }) {
  const picture = pictures[skill];
  if (!picture) return null;
  return (
    <svg viewBox="0 0 24 24" data-mark={skill} aria-hidden="true" className="absolute -top-2 size-7 in-data-[side=left]:-left-2 in-data-[side=right]:-right-2 rounded-full border border-[#a89eca] bg-[#0b0a18] p-0.5">
      {picture}
    </svg>
  );
}

/** The role the Hidden Wolf took from this seat. */
export function RoleMark({ role }: { role: string }) {
  return (
    <span data-learned={role} aria-hidden="true" className="absolute -bottom-0.5 z-1 size-7 in-data-[side=left]:-left-3 in-data-[side=right]:-right-3 rounded-full border border-[#a89eca] bg-[#0b0a18] brightness-75 bg-size-[170%] bg-top bg-no-repeat" style={{ backgroundImage: `url(${artOf(role)})` }} />
  );
}

/** The skill used on each seat in this step. A turn ends with its step, and the marks go with it. */
export function marksOf(turn: TurnView | null, me: number): Map<number, string> {
  // A skill without a target, such as the shield, is on the player.
  return new Map((turn?.used ?? []).flatMap((u) => (u.targets.length ? u.targets : [me]).map((seat) => [seat, u.skill] as const)));
}
