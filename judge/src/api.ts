import type { ErrorCode, Me, Ticket } from '../shared/protocol.ts';
import type { Review } from '../shared/review.ts';
import { DOMAIN, HOME_ORIGIN, JUDGE_ORIGIN } from '../shared/site.ts';

export type Failure = ErrorCode | 'offline';
export type Result = { ticket: Ticket } | { error: Failure };

async function post(path: string, body: object): Promise<Result> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    return { ticket: data };
  } catch {
    return { error: 'offline' };
  }
}

export const createRoom = (board: string, name: string, avatar: string, test: boolean) => post('/api/rooms', { board, name, avatar, test });
export const joinRoom = (code: string, password: string, name: string, avatar: string) =>
  post(`/api/rooms/${code}/join`, { password, name, avatar });
export const joinAsScreen = (code: string, password: string) =>
  post(`/api/rooms/${code}/join`, { password, screen: true });

/** The big screen and a player's phone keep separate tickets, so one browser can be both. */
export type Seat = 'phone' | 'screen';
const ticketKey = (kind: Seat) => `ticket:${kind}`;

export function saveTicket(kind: Seat, ticket: Ticket) {
  localStorage.setItem(ticketKey(kind), JSON.stringify(ticket));
}
export function loadTicket(kind: Seat): Ticket | null {
  try {
    return JSON.parse(localStorage.getItem(ticketKey(kind)) ?? 'null');
  } catch {
    return null;
  }
}
export function dropTicket(kind: Seat, code: string) {
  if (loadTicket(kind)?.code === code) localStorage.removeItem(ticketKey(kind));
}

/** The name and avatar last used on this device. */
export interface Profile {
  name: string;
  avatar: string;
}
export const randomAvatar = () => Math.random().toString(36).slice(2, 12).padEnd(10, '0');
export function loadProfile(): Profile {
  return { name: localStorage.getItem('name') ?? '', avatar: localStorage.getItem('avatar') ?? randomAvatar() };
}
export function saveProfile({ name, avatar }: Profile) {
  localStorage.setItem('name', name);
  localStorage.setItem('avatar', avatar);
}

export async function fetchMe(): Promise<Me | null> {
  try {
    const res = await fetch('/api/me');
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
/** null when there is no such game. */
export async function fetchReview(id: string): Promise<Review | null | 'offline'> {
  try {
    const res = await fetch(`/api/games/${encodeURIComponent(id)}`);
    return res.ok ? await res.json() : res.status === 404 ? null : 'offline';
  } catch {
    return 'offline';
  }
}
export const signOut = () => fetch('/api/auth/logout', { method: 'POST' });
/** Google only knows the judge address, so signing in always goes through it. */
export const signInUrl = (to: string) => {
  const back = isFrontPage() ? HOME_ORIGIN : location.origin;
  const start = `/api/auth/google?to=${encodeURIComponent(back + to)}`;
  return isFrontPage() ? JUDGE_ORIGIN + start : start;
};
export const isFrontPage = () => [HOME_ORIGIN, `https://www.${DOMAIN}`].includes(location.origin);
