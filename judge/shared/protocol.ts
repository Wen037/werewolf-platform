/** What browsers and the server say to each other. */

export const NAME_MAX = 10;
export const CHAT_MAX = 60;
/** How long someone the host moved out of a seat has to watch before sitting down again. */
export const BENCH_SECONDS = 20;

export type ErrorCode =
  | 'badRequest'
  | 'badName'
  | 'noRoom'
  | 'wrongPassword'
  | 'tooManyTries'
  | 'tooManyRooms'
  | 'roomFull'
  | 'seatTaken'
  /** The host moved this player out of a seat a moment ago. */
  | 'benched'
  | 'notHost'
  | 'signedOut'
  | 'noFreeRoom'
  | 'gameOn'
  | 'notReady'
  | 'notNow'
  | 'refused'
  | 'testRoom'
  /** The stage ended before this arrived, so it did not count. */
  | 'tooLate'
  | 'stillOnline';

/** Returned once when creating or joining. The token is this device's key to the room. */
export interface Ticket {
  code: string;
  token: string;
}

/** Why signing in by email did not work. */
/** How long to wait before another code can go to the same address. */
export const CODE_WAIT_SECONDS = 60;
export type EmailError = 'badEmail' | 'tooManyCodes' | 'codesFull' | 'notHuman' | 'notSent' | 'wrongCode' | 'codeGone';

export interface MyAccount {
  name: string;
  avatar: string;
  /** Can sign in with Google. */
  google: boolean;
  /** Null until a Google picture has been fetched. */
  googleAvatar: string | null;
  /** They have picked their name, so only an admin can change it now. */
  named: boolean;
  admin: boolean;
}

/** Someone with an account, as an admin sees them. */
export interface Player {
  id: number;
  name: string;
  avatar: string;
  admin: boolean;
  /** When they signed up. */
  at: number;
}

/** Who is using this browser. */
export interface Me {
  /** At least one way to sign in is set up on this server. */
  signIn: boolean;
  google: boolean;
  email: boolean;
  /** The public Turnstile key, when asking for a code needs a pass. */
  captcha: string | null;
  account: MyAccount | null;
}

/** Using a skill, at night or by day. `skill` is one of the actions in the player's own TurnView. */
export interface Move {
  skill: string;
  targets: number[];
  choice?: string;
}

/** What happens when somebody is poisoned whom the Hidden Wolf guards, after mimicking the Guard: they are safe, or they are safe and the poisoner is out instead. */
export const WOLF_GUARD = ['blocks', 'bounces'] as const;
export type WolfGuard = (typeof WOLF_GUARD)[number];

/** Where the talk of a day starts: next to the sheriff, or next to whoever left last night. The sheriff picks the side. Unless exactly one player left, it is always the sheriff. */
export const SPEAKING_FROM = ['sheriff', 'dead'] as const;
export type SpeakingFrom = (typeof SPEAKING_FROM)[number];

export type RoomAction =
  | { type: 'sit'; seat: number }
  | { type: 'stand' }
  | { type: 'leave' }
  /** The host moves a player to the spectators, or sends a simulated player away. */
  | { type: 'clearSeat'; seat: number }
  /** The host lets a robot play in an empty seat. It is named in the host's language. */
  | { type: 'addRobot'; seat: number; lang: 'zh' | 'en' }
  | { type: 'setBoard'; board: string }
  | { type: 'setSeconds'; step: string; seconds: number }
  | { type: 'setWolfGuard'; rule: WolfGuard }
  | { type: 'setSpeakingFrom'; rule: SpeakingFrom }
  | { type: 'start' }
  | { type: 'swapCards' }
  | { type: 'ready' }
  | { type: 'nightfall' }
  | ({ type: 'move' } & Move)
  /** Picks a skill that counts when the step ends, or by day an exit skill, `badge`, or whom to name. Until then the last pick wins. */
  | ({ type: 'choose' } & Move)
  /** Takes back a pick or a wolf's vote, as if there had been none. Without `skill`, everything of this step. */
  | { type: 'takeBack'; skill?: string }
  /** A wolf confirms their choice of tonight's kill. When all who are awake have, they are told whom they kill. */
  | { type: 'confirmKill' }
  | { type: 'chat'; text: string }
  | { type: 'signup'; join: boolean }
  | { type: 'withdraw' }
  | { type: 'vote'; target: number | null }
  | { type: 'direction'; clockwise: boolean }
  /** null tears the badge up. */
  | { type: 'badge'; target: number | null }
  /** The host ends a stage that has no countdown, such as the talk. */
  | { type: 'next' }
  /** The host starts the stage before this one again, after a wrong tap. Only within the same day. */
  | { type: 'goBack' }
  | { type: 'endGame' }
  /** The host leads the rest of the game at the table, without the site. Roles stay secret. */
  | { type: 'takeOver' }
  /** Takes that back: the site goes on where it stopped. */
  | { type: 'resume' }
  /** A game taken over is finished: everyone sees every role at once. `winner` is a side. */
  | { type: 'reveal'; winner: string }
  /** The voice is gone and the night is waiting for it: go on without. Any player may do this. */
  | { type: 'carryOn' }
  /** "My old phone is gone, that seat is mine." HOST_SEAT asks for the host's place; null takes it back. */
  | { type: 'claim'; seat: number | null }
  | { type: 'answerClaim'; claim: number; ok: boolean };

/** Claims the host's place, for a host who has no seat. */
export const HOST_SEAT = 0;

/**
 * Sent along with a room action. `id` lets a phone send the same action again after a dropped connection
 * without it counting twice. `at` is the moment it was meant for (GameView.at, or '' in the lobby).
 */
export interface Envelope {
  id?: string;
  at?: string;
}

/** Only for the host of a test room. The server refuses these everywhere else. */
export type TestAction =
  /** See and play this seat's phone. */
  | { type: 'watch'; seat: number }
  /** Go to the next stage now. Sent with `at`, so that a double tap does not skip two. */
  | { type: 'skipStage' }
  | { type: 'redeal' };

export type ClientMessage =
  /** `page` is the same each time one open page reconnects, so the server can drop its old connection. */
  | { type: 'hello'; token: string; page?: string }
  /** With `take`, someone just tapped: any other device that is the voice stops. Without it, a page only repeats what it is doing. */
  | { type: 'sound'; on: boolean; take?: boolean }
  /** This device has read out what the judge says at this moment (GameView.at): the news is over, or the countdown can start. */
  | { type: 'said'; at: string }
  | { type: 'close' }
  | RoomAction
  | TestAction;

export interface SeatView {
  seat: number;
  name: string | null;
  avatar: string;
  /** Always true at night: a phone that wakes up for its turn would give the role away. */
  online: boolean;
  /** A robot plays here. */
  robot?: true;
}

/** Where the game is. Public: the big screen and every phone get the same. */
export type Stage =
  /** Everyone looks at their own cards. `guess`: or at the next player's, on a board where nobody knows their own. */
  | { kind: 'cards'; guess?: true }
  | { kind: 'night'; night: number; part: 'fall' }
  /** Nobody knows their own role, so the judge first calls whoever believes to have this one. Those who are right act next. */
  | { kind: 'night'; night: number; part: 'wake'; step: string }
  /** `guess`: comes after a `wake`, so eyes are open already. */
  | { kind: 'night'; night: number; part: 'act' | 'close'; step: string; guess?: true }
  /** After the last step, everyone gets a moment to close their eyes and look the same as the others. */
  | { kind: 'night'; night: number; part: 'dawn' }
  /** `turns`: somebody may have been turned last night, so everyone looks at their own phone. Follows from the board. */
  | { kind: 'signup'; day: number; dawn: boolean; turns?: true }
  /** Round 2 is after a tie. `resumed` goes on with yesterday's election. `withdrawn` counts from the start of this talk. */
  | { kind: 'campaign'; day: number; dawn: boolean; round: 1 | 2; resumed: boolean; order: number[]; clockwise: boolean; candidates: number[]; withdrawn: number[] }
  /** The talk is over: the last chance to withdraw or to break off the day. */
  | { kind: 'lastCall'; day: number; candidates: number[]; withdrawn: number[] }
  | { kind: 'sheriffVote'; day: number; round: 1 | 2; candidates: number[]; voters: number[] }
  /** The judge announces what just happened. */
  | { kind: 'news'; day: number; dawn: boolean; events: PublicEvent[] }
  /** Time for exit skills and the badge. The same for every exit, so nobody can tell who had a skill. */
  | { kind: 'exit'; day: number; badge: number | null; /** The sheriff only lost a card, so may keep the badge. */ keeps: boolean; /** False when everyone knows that nobody can use a skill, and only the badge is left. */ asks: boolean; /** The one who was just shot or made to self-destruct, if nobody else is asked. */ named?: number; /** Somebody was just made to self-destruct, and may take one along. */ blown?: true }
  /** Last night has not been announced yet, but is about to be: whoever can still save somebody may do so. `broke` wants to break off the talk, which happens right after. */
  | { kind: 'rescue'; day: number; broke?: { seat: number; /** Challenged by a Knight; without it this is a self-destruct. */ duel?: number } }
  | { kind: 'direction'; day: number; /** The night has just ended, with nothing to announce. */ dawn?: true; sheriff: number; /** Who speaks first either way. */ first: { clockwise: number; counter: number }; /** The talk starts next to this player, who left last night, and not next to the sheriff. */ dead?: number }
  | { kind: 'speech'; day: number; dawn?: true; /** Last night is announced after this talk. */ late?: true; order: number[]; clockwise: boolean; start: SpeechStart; /** Started next to this player, who left last night. */ dead?: number }
  /** The detective names a player instead of a vote. */
  | { kind: 'verdict'; day: number; seat: number }
  | { kind: 'exileVote'; day: number; round: 1 | 2; candidates: number[]; voters: number[] }
  /** The first exile vote of the day is counted. Whoever has the skill may undo it. */
  | { kind: 'revote'; day: number }
  /** The vote was undone: this player speaks once more, then everyone votes again. */
  | { kind: 'plea'; day: number; seat: number }
  /** After the exile vote and before the night, on a board where somebody has a skill for it. */
  | { kind: 'dusk'; day: number }
  | { kind: 'exilePk'; day: number; tied: number[]; /** The robot is among them, and does not talk. */ silent?: number }
  | { kind: 'lastWords'; day: number; seats: number[] }
  /** The host leads the game at the table. The phones only show their own role. */
  | { kind: 'manual'; day: number }
  /** `manual`: finished at the table, so nobody has a score. */
  | { kind: 'over'; manual?: true; day: number; winner: string; winners: number[]; players: Revealed[]; mvp: number[]; /** What ended the game. Missing in games stored before it was added. */ events?: PublicEvent[]; dawn?: boolean };

export type DayKind = Exclude<Stage['kind'], 'cards' | 'night' | 'manual'>;

/** Who decided where the talk starts: nobody but chance, the sheriff, chance because the sheriff did not choose or has left, or it goes on after a break. */
export type SpeechStart = 'random' | 'chosen' | 'silent' | 'absent' | 'again';

/** `extra`: votes that nobody cast, such as the Crow's. */
export type VoteRow = { target: number; voters: number[]; score: number; extra?: number };
type Votes = { votes: Record<number, number | null>; rows: VoteRow[]; round: 1 | 2 };
/** What everyone at the table may know. Never says how somebody died at night. */
export type PublicEvent =
  | { type: 'signup' | 'followed'; seats: number[] }
  /** `inRow`: so many quiet nights in a row, from the second on, where they win the game. */
  | { type: 'nightDeaths'; seats: number[]; inRow?: number }
  | { type: 'withdraw' | 'sheriffElected' | 'idiotRevealed' | 'lastStand' | 'standIn' | 'disqualified' | 'badgeTaken' | 'exiled' | 'selfDestruct'; seat: number }
  /** `boomFailed`, `induceFailed`: this player is protected, so the talk goes on. `induced`: was made to self-destruct. `venom`: the Pufferfish was killed by the wolves. */
  /** `catRevealed`, `catLeaves`: the White Cat stays for a while, and is out in the end. `stayed`: was shot or named, but is protected. */
  | { type: 'boomFailed' | 'induceFailed' | 'induced' | 'venom' | 'catRevealed' | 'catLeaves' | 'woundedLeaves' | 'stayed' | 'rewind' | 'exileHeld'; seat: number }
  /** `woundedLeaves`: was hurt last night, and leaves by day. The news says `revealed` instead, so this is only in games stored before that. */
  /** `exileHeld`: got the most votes, but the Awakened Guard's shield held, so nobody left today. */
  /** `rewind`: the Sequence Prince undoes the vote. */
  /** The Pufferfish takes everyone who voted for it. */
  | { type: 'sting'; seat: number; targets: number[] }
  /** `electionPaused`: a self-destruct stopped the election, and it goes on tomorrow. */
  /** `noLastWords`: somebody left, and nobody may speak. */
  | { type: 'badgeLost' | 'noExile' | 'electionPaused' | 'noLastWords' }
  | ({ type: 'sheriffVote' | 'exileVote' } & Votes)
  /** The Bear, every day at daybreak. `yes`: a wolf is next to it. */
  | { type: 'roar'; yes: boolean }
  | { type: 'cardLost'; seat: number; left: number }
  /** `shielded`: the Phantom Wolf's shield held, so nobody left today. */
  /** `dead`: is out with it, because the detective named this player, or as the Masked Man who was hurt at night. */
  | { type: 'revealed'; seat: number; role: string; shielded?: true; dead?: true }
  | { type: 'duel'; by: number; target: number; hit: boolean; held?: true }
  /** `take`: along with a self-destruct. */
  | { type: 'shoot' | 'take' | 'accuse' | 'badgePassed'; by: number; target: number }
  | { type: 'badgeTorn'; by: number }
  | { type: 'gameOver'; winner: string };

/** One player after the game, when nothing is secret any more. */
export interface Revealed {
  seat: number;
  roles: string[];
  score: number;
  items: { key: string; points: number }[];
}

export type WayOut = 'exile' | 'night' | 'boom' | 'blown' | 'love' | 'duel' | 'shot' | 'named' | 'taken' | 'late';
/** What everybody can see about a seat. */
export interface SeatStatus {
  seat: number;
  out: WayOut | null;
  /** Left after breaking a rule. The role still counts as alive. */
  absent: boolean;
  /** What everyone at the table can tell from what happened in the open, for example the Idiot. `wolf` is a wolf of whatever kind, and `good` is whoever a Knight lost a duel to. */
  role: string | null;
  /** Dual identity: has lost one of two cards. */
  hurt: boolean;
  /** Tried to self-destruct today, was made to, or was voted out, and the Awakened Guard's shield held. */
  shielded?: true;
}

/** What one player may do or know in the current day stage. */
export interface DayView {
  signedUp?: boolean;
  /** Missing until this player has voted. It can change until the stage ends. */
  vote?: number | null;
  /** Behind the "Skill" button that every phone shows. */
  skills: SkillView[];
  /** Whom the Awakened Guard protects today. */
  ward?: number;
  /** Whom the wolves attacked last night, for the Alchemist, until it is announced. */
  knives?: number[];
  /** Whom the Alchemist saved from that. */
  revived?: number;
  /** Why this player's exit skills cannot be used, such as 'poison' or 'poisonOrDream'. Only for that player, once they are out. */
  blocked?: string[];
  /** Has just left and is asked about exit skills, with a skill or without. */
  asked?: true;
  /** Chosen but not confirmed. It counts when time is up. */
  draft?: { skill: string; target: number | null };
  /** Whom the badge can go to, when this player has to pass it on. */
  badge?: number[];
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
  /** Can be confirmed with `move` to use it at once. Without that it counts when time is up, like any other skill picked with `choose`. */
  confirm: boolean;
}

/** What one player sees when it is their turn at night. */
export interface TurnView {
  skills: SkillView[];
  /** Picked but not used yet: these count when the step ends. */
  picks: Move[];
  /** Skills already used in this step. */
  used: { skill: string; targets: number[]; /** What was given, for a gift. */ choice?: string }[];
  sealed: boolean;
  /** Nobody knows their own role: this player may say to be the one who is called. */
  open?: true;
  chat: ChatText[] | null;
  teammates?: number[];
  /** Which wolf each of the pack is, this player too, by seat. */
  packRoles?: Record<number, string>;
  votes?: Record<number, number | null>;
  /** The Alchemist's mist: the wolves can only kill one of these tonight, and have to. */
  mist?: number[];
  /** The Eclipse Consort turned a skill back, so she has none any more. */
  worked?: true;
  /** The pack only meets tonight, and may not kill yet. */
  early?: true;
  /** The card the Treasure Master used last night, which is not on offer tonight. */
  lastCard?: string;
  /** The wolves who have yet to confirm the kill. Only for a wolf who has one to decide on. */
  unsure?: number[];
  /** Whom they kill tonight, once all have confirmed; empty for nobody. It is final, also when chance decided a tie. */
  kill?: number[];
  /** null: the antidote is gone, so the witch no longer sees who was attacked. */
  knives?: number[] | null;
  potions?: { save: boolean; poison: boolean };
  checked?: { seat: number; result: string }[];
  babies?: number[];
  lucky?: string | null;
  /** The one skill the Merchant gave this player, or null once it is used. It keeps for any later night. */
  gift?: string | null;
  /** The Hunter was not blocked tonight. When blocked, `sealed` says so. */
  feared?: false;
  exiled?: { seat: number; camp: string } | null;
  /** The Masked Wolf looked at this player tonight: dancing or not. */
  dancing?: { seat: number; yes: boolean };
  /** Whom the Dreamer chose last night. The same player again tonight is out. */
  dreamt?: number;
}

export interface GameView {
  stage: Stage;
  /** Names this stage of this deal. Sent back with every action. */
  at: string;
  /** Server time in milliseconds when this stage ends; null when it waits for people, or at night for the voice. */
  endsAt: number | null;
  /** What the talk leads to, for the host who ends it: a kind of stage. Follows from what everyone has heard; null when no talk is on. */
  next: Stage['kind'] | null;
  /** The stage that the host can start again, or null. */
  back: DayKind | null;
  /** How many have looked at their cards. */
  ready: number;
  seats: SeatStatus[];
  sheriff: number | null;
  /** The Detective has revealed today, so nobody can self-destruct. Public. */
  calm?: true;
  /** What the judge has told the whole table so far, in order. Public. */
  record: RecordEntry[];
  /** Every vote that has been counted, in order. Public. */
  votes: VoteNote[];
  /** The id of the review page, once the finished game is stored. */
  review: string | null;
  /** Lets the host add to the review of a game taken over by hand. Only for the host. */
  fill?: string;
  me: { /** Empty while this player does not know their own role. */ cards: CardView[]; /** Dual identity: the cards this player has lost, once that was announced. */ lost: CardView[]; /** The next player's role, on a board where nobody knows their own. */ neighbour?: { seat: number; role: string }; /** Whether this player was right to wake. Missing until they did. */ opened?: { step: string; right: boolean }; combos: string[]; mimic: string | null; /** First or second Seer to wake, on boards with two. */ order: number | null; /** This wolf now kills alone: the seats of the pack, which is gone. */ armed: number[] | null; /** At night, from the second on, for a wolf who does not meet the pack: whether to wake with the Werewolves and kill. Null for everyone else. */ knife: boolean | null; /** Was turned into a wolf, and has been told so. */ turned: boolean; ready: boolean; /** What chance picked last night, because this player had not. Only for as long as it is shown. */ drawn: DrawnPick[]; /** What this player did and was told on earlier turns. */ past: PastNote[]; turn: TurnView | null; day: DayView | null } | null;
}

/** What the robot answers the pack. */
export interface RobotReply { say: 'hello' | 'boomAtCall' | 'boomAtTalk' | 'noBoom' | 'follow' | 'noFollow' | 'cannotFollow'; target?: number }
/** `text` is empty when the robot wrote it. */
export interface ChatText { seat: number; text: string; robot?: RobotReply }

/** One line of the public record. Only ever holds what has been announced. */
export type RecordEntry = { day: number } & (
  | { event: PublicEvent }
  /** Who speaks first. `still`: those still running, when yesterday's election goes on. */
  | { order: { first: number; clockwise: boolean; start: SpeechStart; dead?: number; still?: number[] } }
  /** They speak again before the next vote. */
  | { tied: number[] }
  /** The host went back to this stage, and what came after it does not count. */
  | { back: DayKind }
);

/** A skill that has to be used, and was used at random because its owner did not choose. */
export interface DrawnPick { skill: string; targets: number[]; choice?: string }

export interface VoteNote { day: number; type: 'sheriffVote' | 'exileVote'; round: 1 | 2; /** The Sequence Prince undid it. */ undone?: true; /** Whoever got the most votes is protected, and stayed. */ held?: true; votes: Record<number, number | null>; /** With the sheriff's extra half. */ rows: VoteRow[]; /** Who wore the badge while voting. */ sheriff: number | null }

export type PastNote = { night: number } & (
  | { kind: 'skill'; skill: string; targets: number[]; result?: string | boolean; choice?: string }
  | { kind: 'babies' | 'hit'; seats: number[] }
  /** What the pack or the Golden Babies wrote to each other. */
  | { kind: 'chat'; pack: boolean; lines: ChatText[] }
  | { kind: 'pack'; mates: number[]; /** By seat. Missing in games from before it was told. */ roles?: Record<number, string>; votes: Record<number, number | null>; /** Whom they killed in the end, null for nobody. Missing in games from before it was told. */ target?: number | null }
  | { kind: 'notFeared' }
  | { kind: 'lucky'; gift: string }
  | { kind: 'exiled'; seat: number; camp: string }
  | { kind: 'sealed'; pack: boolean; roles?: Record<number, string> }
  /** Could use this skill and did not. */
  | { kind: 'idle'; skill: string }
);

/** Every role, for the host of a test room only. */
export interface TesterView {
  /** The seat whose phone is being shown. */
  watching: number | null;
  seats: { seat: number; roles: string[]; acting: boolean }[];
  /** Every skill used so far, in order. */
  log: TestMove[];
}

export interface TestMove {
  /** The stage it was used in, as in `GameView.at`. */
  at: string;
  round: number;
  night: boolean;
  seat: number;
  skill: string;
  targets: number[];
  choice?: string;
  /** Tapped by the tester, not made up for a simulated player. */
  you: boolean;
}

export interface ClaimView {
  id: number;
  /** The seat asked for, or HOST_SEAT. */
  seat: number;
  /** Whose place it is, and the name typed on the new phone. */
  owner: string;
  name: string;
  /** Whether both are signed in to one account, which nobody can fake. `none`: the owner never signed in. */
  account: 'same' | 'other' | 'none';
  /** This player already agreed, and one more has to. */
  agreed: boolean;
}

/** Everything one device is allowed to see. */
export interface RoomView {
  code: string;
  password: string;
  board: string;
  seconds: Record<string, number>;
  /** Only matters on a board where `wolfCanGuard`. */
  wolfGuard: WolfGuard;
  /** Only matters on a board where `sheriffRuns`. */
  speakingFrom: SpeakingFrom;
  /** Timed steps of this board, in order: the night first, then the day. */
  steps: string[];
  seats: SeatView[];
  /** Some device has the judge's voice on. */
  voice: boolean;
  me: { kind: 'host' | 'player' | 'screen'; name: string; avatar: string; seat: number | null; claim: number | null; /** Before a game: server time in milliseconds from when this player may sit down again, after the host moved them out. It may have passed. */ benched: number | null; /** A spectator: stood up, was moved out, or found the seats taken or a game on. May still sit down before a game when a seat is empty. */ watching: boolean };
  /** People on a new phone that this player is asked to recognise. */
  claims: ClaimView[];
  game: GameView | null;
  /** A test room: simulated players fill the seats and nobody else can join. */
  test: boolean;
  tester?: TesterView;
}

export type ServerMessage =
  /** `now` is the server's clock, so phones with a wrong clock still count down correctly. */
  | { type: 'room'; room: RoomView; now: number }
  /** The action with this id counted, now or the first time it arrived. */
  | { type: 'done'; id: string }
  | { type: 'error'; error: ErrorCode; id?: string }
  /** Another device is the judge's voice now, so this one must be silent. */
  | { type: 'muted' }
  | { type: 'closed' };
