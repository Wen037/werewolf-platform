import type { ClientMessage, ErrorCode, GameView, RoomView } from '../../shared/protocol.ts';

export interface PhoneProps {
  room: RoomView;
  live: boolean;
  /** Actions the server has not confirmed yet. */
  waiting: ClientMessage[];
  /** The action the server confirmed last. */
  done: ClientMessage | null;
  error: ErrorCode | null;
  send: (m: ClientMessage) => void;
}
export type Mine = NonNullable<GameView['me']>;
