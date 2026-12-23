/** What browsers and the server say to each other. */

export const NAME_MAX = 10;
export const CHAT_MAX = 60;
/** An avatar is drawn from this short text, so there are no pictures to store. */
export const AVATAR = /^[\w-]{1,20}$/;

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
  | 'noFreeRoom'
  | 'gameOn'
  | 'notReady'
  | 'notNow'
  | 'refused'
  | 'testRoom'
  | 'signInFirst';

/** Returned once when creating or joining. The token is this device's key to the room. */
export interface Ticket {
  code: string;
  token: string;
}

/** Who is using this browser. */
export interface Me {
  /** Google sign-in is set up on this server. */
  signIn: boolean;
  account: { name: string; avatar: string } | null;
}

/** Using a skill, at night or by day. `skill` is one of the actions in the player's own TurnView. */
export interface Move {
  skill: string;
  targets: number[];
  choice?: string;
}

export type RoomAction =
  | { type: 'sit'; seat: number }
  | { type: 'stand' }
  | { type: 'leave' }
  | { type: 'clearSeat'; seat: number }
  | { type: 'setBoard'; board: string }
  | { type: 'setSeconds'; step: string; seconds: number }
  | { type: 'start' }
  | { type: 'swapCards' }
  | { type: 'ready' }
  | { type: 'nightfall' }
  | ({ type: 'move' } & Move)
  | { type: 'chat'; text: string }
  | { type: 'signup'; join: boolean }
  | { type: 'withdraw' }
  | { type: 'vote'; target: number | null }
  | { type: 'direction'; clockwise: boolean }
  /** null tears the badge up. */
  | { type: 'badge'; target: number | null }
  /** The host ends a stage that has no countdown, such as the talk. */
  | { type: 'next' }
  | { type: 'endGame' };

/** Only for the host of a test room. The server refuses these everywhere else. */
export type TestAction =
  /** See and play this seat's phone. */
  | { type: 'watch'; seat: number }
  /** Go to the next stage now. */
  | { type: 'skipStage' }
  | { type: 'redeal' };

export type ClientMessage =
  | { type: 'hello'; token: string }
  | { type: 'sound'; on: boolean }
  | { type: 'close' }
  | RoomAction
  | TestAction;

export interface SeatView {
  seat: number;
  name: string | null;
  avatar: string;
  online: boolean;
}

/** Where the game is. Public: the big screen and every phone get the same. */
export type Stage =
  /** Everyone looks at their own cards. */
  | { kind: 'cards' }
  | { kind: 'night'; night: number; part: 'fall' }
  | { kind: 'night'; night: number; part: 'act' | 'close'; step: string }
  /** Everyone checks whether they were turned into a wolf overnight. */
  | { kind: 'turnCheck'; day: number }
  | { kind: 'signup'; day: number }
  | { kind: 'campaign'; day: number; order: number[]; clockwise: boolean; candidates: number[] }
  | { kind: 'sheriffVote'; day: number; candidates: number[]; voters: number[] }
  /** The judge announces what just happened. */
  | { kind: 'news'; day: number; events: PublicEvent[] }
  /** Time for exit skills and the badge. The same for every exit, so nobody can tell who had a skill. */
  | { kind: 'exit'; day: number; badge: number | null }
  | { kind: 'direction'; day: number; sheriff: number }
  | { kind: 'speech'; day: number; order: number[]; clockwise: boolean }
  /** The detective names a player instead of a vote. */
  | { kind: 'verdict'; day: number; seat: number }
  | { kind: 'exileVote'; day: number; round: 1 | 2; candidates: number[]; voters: number[] }
  | { kind: 'exilePk'; day: number; tied: number[] }
  | { kind: 'lastWords'; day: number; seat: number }
  | { kind: 'over'; day: number; winner: string; winners: number[]; players: Revealed[]; mvp: number[] };

export type VoteRow = { target: number; voters: number[]; score: number };
type Votes = { votes: Record<number, number | null>; rows: VoteRow[]; round: 1 | 2 };
/** What everyone at the table may know. Never says how somebody died at night. */
export type PublicEvent =
  | { type: 'signup' | 'nightDeaths' | 'followed'; seats: number[] }
  | { type: 'withdraw' | 'sheriffElected' | 'idiotRevealed' | 'lastStand' | 'standIn' | 'disqualified' | 'badgeTaken' | 'exiled' | 'selfDestruct'; seat: number }
  | { type: 'badgeLost' | 'noExile' }
  | ({ type: 'sheriffVote' | 'exileVote' } & Votes)
  | { type: 'cardLost'; seat: number; left: number }
  | { type: 'revealed'; seat: number; role: string }
  | { type: 'duel'; by: number; target: number; hit: boolean }
  | { type: 'shoot' | 'accuse' | 'badgePassed'; by: number; target: number }
  | { type: 'badgeTorn'; by: number }
  | { type: 'gameOver'; winner: string };

/** One player after the game, when nothing is secret any more. */
export interface Revealed {
  seat: number;
  roles: string[];
  score: number;
  items: { key: string; points: number }[];
}

export type WayOut = 'exile' | 'night' | 'boom' | 'love' | 'duel' | 'shot' | 'named';
/** What everybody can see about a seat. */
export interface SeatStatus {
  seat: number;
  out: WayOut | null;
  /** Left after breaking a rule. The role still counts as alive. */
  absent: boolean;
  /** Shown to everyone, for example by the Idiot. */
  role: string | null;
  /** Dual identity: has lost one of two cards. */
  hurt: boolean;
}

/** What one player may do or know in the current day stage. */
export interface DayView {
  signedUp?: boolean;
  /** Missing until this player has voted. */
  vote?: number | null;
  /** Behind the "Skill" button that every phone shows. */
  skills: SkillView[];
  /** Whom the badge can go to, when this player has to pass it on. */
  badge?: number[];
  turned?: boolean;
}

export interface CardView {
  role: string;
  /** This card copied the player's other one. */
  copied: boolean;
}

export interface SkillView {
  skill: string;
  /** How many players to choose. */
  pick: number;
  /** Seats that can be chosen. */
  seats: number[];
  choices: string[];
  /** Chosen together with the pack. Can change until time runs out. */
  team: boolean;
  /** The server picks at random if the player does not. */
  required: boolean;
}

/** What one player sees when it is their turn at night. */
export interface TurnView {
  skills: SkillView[];
  /** Skills already used in this step. */
  used: { skill: string; targets: number[] }[];
  sealed: boolean;
  chat: { seat: number; text: string }[] | null;
  teammates?: number[];
  votes?: Record<number, number | null>;
  /** null: the antidote is gone, so the witch no longer sees who was attacked. */
  knives?: number[] | null;
  potions?: { save: boolean; poison: boolean };
  checked?: { seat: number; result: string }[];
  babies?: number[];
  lucky?: string | null;
  /** Whether the hunter could shoot tonight. Never says why not. */
  canShoot?: boolean;
  exiled?: { seat: number; camp: string } | null;
}

export interface GameView {
  stage: Stage;
  /** Server time in milliseconds when this stage ends; null when it waits for people. */
  endsAt: number | null;
  /** How many have looked at their cards. */
  ready: number;
  seats: SeatStatus[];
  sheriff: number | null;
  me: { cards: CardView[]; combos: string[]; ready: boolean; turn: TurnView | null; day: DayView | null } | null;
}

/** Every role, for the host of a test room only. */
export interface TesterView {
  /** The seat whose phone is being shown. */
  watching: number | null;
  seats: { seat: number; roles: string[]; acting: boolean }[];
}

/** Everything one device is allowed to see. */
export interface RoomView {
  code: string;
  password: string;
  board: string;
  seconds: Record<string, number>;
  /** Timed steps of this board, in order: the night first, then the day. */
  steps: string[];
  seats: SeatView[];
  /** At least one device has the judge's voice on. */
  voice: boolean;
  me: { kind: 'host' | 'player' | 'screen'; name: string; avatar: string; seat: number | null };
  game: GameView | null;
  /** A test room: simulated players fill the seats and nobody else can join. */
  test: boolean;
  tester?: TesterView;
}

export type ServerMessage =
  /** `now` is the server's clock, so phones with a wrong clock still count down correctly. */
  | { type: 'room'; room: RoomView; now: number }
  | { type: 'error'; error: ErrorCode }
  | { type: 'closed' };
