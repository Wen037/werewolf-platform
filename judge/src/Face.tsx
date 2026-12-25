import type { SeatStatus, SeatView, WayOut } from '../shared/protocol.ts';
import { headOf } from './art.ts';
import { Avatar } from './Avatar.tsx';

/** The picture on a seat during a game. Holds only what everyone at the table can see. */
export interface SeatFace {
  avatar: string;
  /** Takes the place of the player's own picture once everyone knows the role. */
  role: string | null;
  way: WayOut | null;
  gone: boolean;
}
export const faceOf = (seat: SeatView, status: SeatStatus): SeatFace =>
  ({ avatar: seat.avatar, role: status.role, way: status.out, gone: status.out !== null || status.absent });

/** Black and white for whoever is out. `dark` keeps the picture from lighting up a room at night. */
export function Face({ avatar, role, way, gone, dark = false }: SeatFace & { dark?: boolean }) {
  const head = role && headOf(role);
  const tone = `size-full ${gone ? 'grayscale' : ''} ${dark ? 'brightness-[0.45]' : gone ? 'brightness-75' : ''}`;
  return (
    <span data-face={role ?? ''} data-gone={gone || undefined} className="absolute inset-0 overflow-hidden rounded-full">
      {head
        ? <img src={head} alt="" className={`bg-[#cfc6e6] object-cover ${tone}`} />
        : <Avatar seed={avatar} className={tone} />}
      {way === 'exile' && <Handcuffs />}
      {(way === 'boom' || way === 'blown') && <Blast way={way} />}
    </span>
  );
}

const over = 'absolute top-[10%] left-1/2 w-[56%] -translate-x-1/2 drop-shadow-[0_1px_2px_rgb(0_0_0/0.9)]';

function Handcuffs() {
  return (
    <svg viewBox="0 0 48 34" aria-hidden="true" data-way="exile" className={over}>
      <g fill="none" stroke="#1a1433" strokeWidth="8"><circle cx="12" cy="21" r="8.5" /><circle cx="36" cy="21" r="8.5" /><path d="M16 11q8-8 16 0" /></g>
      <g fill="none" stroke="#f1f3fa" strokeWidth="4.5"><circle cx="12" cy="21" r="8.5" /><circle cx="36" cy="21" r="8.5" /></g>
      <path d="M16 11q8-8 16 0" fill="none" stroke="#f1f3fa" strokeWidth="3.5" strokeDasharray="4 2" />
    </svg>
  );
}

function Blast({ way }: { way: WayOut }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" data-way={way} className={over}>
      <path d="m24 1 5 11 10-7-2 12 10 2-8 7 7 9-12-1 1 12-10-7-6 8-4-10-11 4 4-11-7-6 9-4-4-11 11 4z" fill="#ff5a1f" stroke="#3a0d12" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="m24 11 3 7 7-3-2 7 6 3-6 3 2 6-7-2-3 6-3-6-6 2 1-6-6-3 6-3-2-7 7 3z" fill="#ffd23f" />
      <circle cx="24" cy="25" r="4" fill="#fff6d0" />
    </svg>
  );
}
