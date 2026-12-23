import type { ErrorCode } from '../shared/protocol.ts';

/** Something a person did that is not allowed. The browser shows the text for the code. */
export class RoomError extends Error {
  code: ErrorCode;
  constructor(code: ErrorCode) {
    super(code);
    this.code = code;
  }
}
