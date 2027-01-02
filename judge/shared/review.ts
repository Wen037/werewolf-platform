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
  /** The host took the game over by hand, so it has no scores. */
  manual?: {
    /** The day on which the site stopped. */
    day: number;
    /** Who was out by then. */
    out: number[];
    /** Until when the host can add to it. */
    until: number;
    /** The host has added something. */
    filled: boolean;
  };
}

export const GUEST_DAYS = 30;

/** How far back the past games of an account go. */
export const HISTORY_DAYS = 30;

/** One past game, as the person who took part sees it in their list. */
export interface PastGame {
  id: string;
  board: string;
  winner: string;
  endedAt: number;
  /** Null for a host who only watched. */
  mine: { seat: number; roles: string[]; won: boolean } | null;
}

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
  /** Written down by the host afterwards, not recorded by the site. */
  added?: true;
  night?: number;
  day?: number;
  [key: string]: unknown;
}

export const REVIEW_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
