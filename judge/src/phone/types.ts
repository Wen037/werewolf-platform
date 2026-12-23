import type { ClientMessage, ErrorCode, GameView, RoomView } from '../../shared/protocol.ts';

export interface PhoneProps {
  room: RoomView;
  live: boolean;
  error: ErrorCode | null;
  send: (m: ClientMessage) => void;
}
export type Mine = NonNullable<GameView['me']>;
