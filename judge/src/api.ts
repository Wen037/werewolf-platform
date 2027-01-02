import type { Lang } from '../shared/boards.ts';
import type { EmailError, ErrorCode, Me, Player, Ticket } from '../shared/protocol.ts';
import type { PastGame, Review, ReviewEvent } from '../shared/review.ts';
import { HOME_ORIGIN, JUDGE_ORIGIN } from '../shared/site.ts';

export type Failure = ErrorCode | 'offline';
export type Result = { ticket: Ticket } | { error: Failure };

async function post(path: string, body: object, retries = 0): Promise<Result> {
  try {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    // Only retry the join queue. A password refusal needs a new decision.
    if (retries && res.status === 429 && res.headers.get('Retry-After') === '30') {
      await new Promise((resolve) => setTimeout(resolve, 30_000));
      return post(path, body, retries - 1);
    }
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    return { ticket: data };
  } catch {
    return { error: 'offline' };
  }
}

/** Without a name, the room makes one up in `lang`. */
export const createRoom = (board: string, name: string, avatar: string, test: boolean, lang: Lang) => post('/api/rooms', { board, name, avatar, test, lang });
export const joinRoom = (code: string, password: string, name: string, avatar: string, lang: Lang) =>
  post(`/api/rooms/${code}/join`, { password, name, avatar, lang }, 2);
export const joinAsScreen = (code: string, password: string) =>
  post(`/api/rooms/${code}/join`, { password, screen: true }, 2);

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
/** The host's phone keeps the key of each game it took over, so that the review can be completed later. */
const fillKey = (id: string) => `fill:${id}`;
export const keepFillKey = (id: string, key: string) => localStorage.setItem(fillKey(id), key);
const fillHeaders = (id: string): Record<string, string> => { const key = localStorage.getItem(fillKey(id)); return key ? { 'X-Fill-Key': key } : {}; };
/** Whether this phone or account may still add to the review. */
export async function mayFill(id: string): Promise<boolean | 'offline'> {
  try {
    const { ok, status } = await fetch(`/api/games/${encodeURIComponent(id)}/fill`, { headers: fillHeaders(id) });
    return ok || (status < 500 ? false : 'offline');
  } catch {
    return 'offline';
  }
}
/** Replaces everything that was added. False when it did not work. */
export const saveFill = (id: string, entries: ReviewEvent[]) =>
  fetch(`/api/games/${encodeURIComponent(id)}/fill`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...fillHeaders(id) }, body: JSON.stringify({ entries }) }).then((r) => r.ok, () => false);
/** The finished games of the last `HISTORY_DAYS` days that this account took part in. */
export async function fetchHistory(): Promise<PastGame[] | 'offline'> {
  try {
    const res = await fetch('/api/history');
    return res.ok ? await res.json() : 'offline';
  } catch {
    return 'offline';
  }
}
/** False when it did not work, so the person is still signed in. */
export const signOut = (everywhere = false) => fetch(`/api/auth/logout${everywhere ? '?everywhere' : ''}`, { method: 'POST' }).then((r) => r.ok, () => false);
/** Google only knows the judge address, so signing in always goes through it. */
export const signInUrl = (to: string) => {
  const page = `/sign-in?to=${encodeURIComponent(location.origin + to)}`;
  return isFrontPage() ? JUDGE_ORIGIN + page : page;
};
export const googleUrl = (to: string) => `${isFrontPage() ? JUDGE_ORIGIN : ''}/api/auth/google?to=${encodeURIComponent(to)}`;

async function emailCall<T>(path: string, body: object): Promise<{ value: T } | { error: EmailError | 'offline'; wait?: number }> {
  try {
    const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.status === 204) return { value: undefined as T };
    const data = await res.json();
    return res.ok ? { value: data } : { error: data.error, wait: data.wait };
  } catch {
    return { error: 'offline' };
  }
}
export const sendCode = (email: string, lang: string, captcha: string | null) => emailCall<undefined>('/api/auth/email', { email, lang, captcha });
/** `to` in the answer has been checked by the server, so it is safe to open. */
export const checkCode = (code: string, to: string) => emailCall<{ to: string; named: boolean }>('/api/auth/email/verify', { code, to });
export const isFrontPage = () => location.origin === HOME_ORIGIN;

/** For admins. */
export async function fetchPlayers(search: string, before?: number): Promise<{ players: Player[]; more: boolean } | 'notAdmin' | 'offline'> {
  try {
    const res = await fetch(`/api/players?${new URLSearchParams({ search, ...(before && { before: String(before) }) })}`);
    return res.ok ? await res.json() : res.status === 403 ? 'notAdmin' : 'offline';
  } catch {
    return 'offline';
  }
}
/** Returns the name as the server keeps it. */
export async function renamePlayer(id: number, name: string): Promise<{ name: string } | { error: Failure }> {
  try {
    const res = await fetch(`/api/players/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    if (res.ok) return await res.json();
    return { error: res.status === 400 ? (await res.json()).error : 'offline' };
  } catch {
    return { error: 'offline' };
  }
}
