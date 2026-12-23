/** A finished game as its review page shows it. Anyone with the link can see it, so it holds no account data. */
export interface Review {
  board: string;
  code: string;
  winner: string;
  lastDay: number;
  endedAt: number;
  players: ReviewPlayer[];
  /** Everything that happened, in order, including what was secret during the game. */
  events: ReviewEvent[];
  /** Nobody was signed in, so it is only kept for `GUEST_DAYS` and the message board cannot link to it. */
  guest?: true;
}

export const GUEST_DAYS = 30;

export interface ReviewPlayer {
  seat: number;
  name: string;
  avatar: string;
  roles: string[];
  won: boolean;
  mvp: boolean;
  score: number;
  items: { key: string; points: number }[];
}

/** One entry of the engine's log. Either `night` or `day` says when. */
export interface ReviewEvent {
  type: string;
  public: boolean;
  night?: number;
  day?: number;
  [key: string]: unknown;
}

export const REVIEW_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
