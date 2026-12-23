import type { ErrorCode, Ticket } from '../shared/protocol.ts';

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

export const createRoom = (board: string, name: string, test: boolean) => post('/api/rooms', { board, name, test });
export const joinRoom = (code: string, password: string, name: string) =>
  post(`/api/rooms/${code}/join`, { password, name });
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

export const savedName = () => localStorage.getItem('name') ?? '';
export const saveName = (name: string) => localStorage.setItem('name', name);
