import type { ClientMessage, ErrorCode, GameView, RoomView } from '../../shared/protocol.ts';

export interface PhoneProps {
  room: RoomView;
  live: boolean;
  /** An action is not confirmed by the server yet. */
  busy: boolean;
  error: ErrorCode | null;
  send: (m: ClientMessage) => void;
}
export type Mine = NonNullable<GameView['me']>;
