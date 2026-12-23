/** What browsers and the server say to each other. */

export const NAME_MAX = 10;

export type ErrorCode =
  | 'badRequest'
  | 'badName'
  | 'noRoom'
  | 'wrongPassword'
  | 'tooManyTries'
  | 'roomFull'
  | 'seatTaken'
  | 'notHost'
  | 'signedOut'
  | 'noFreeRoom';

/** Returned once when creating or joining. The token is this device's key to the room. */
export interface Ticket {
  code: string;
  token: string;
}

export type ClientMessage =
  | { type: 'hello'; token: string }
  | { type: 'sit'; seat: number }
  | { type: 'stand' }
  | { type: 'leave' }
  | { type: 'clearSeat'; seat: number }
  | { type: 'setBoard'; board: string }
  | { type: 'close' };

export interface SeatView {
  seat: number;
  name: string | null;
  online: boolean;
}

/** Everything one device is allowed to see. */
export interface RoomView {
  code: string;
  password: string;
  board: string;
  seats: SeatView[];
  me: { kind: 'host' | 'player' | 'screen'; name: string; seat: number | null };
}

export type ServerMessage =
  | { type: 'room'; room: RoomView }
  | { type: 'error'; error: ErrorCode }
  | { type: 'closed' };
