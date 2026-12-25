import type { ClientMessage, RoomAction } from '../shared/protocol.ts';
import { addMember, applyAction, newRoom, timeUp, viewFor, type Presence, type RoomState } from '../worker/room-state.ts';

export const seen = (...online: string[]): Presence => ({ online: new Set(online), voice: true });

export const act = (s: RoomState, token: string, a: RoomAction, now = 0, seed = 1, online: ReadonlySet<string> = new Set()) => applyAction(s, token, a, { now, seed: () => seed, id: () => '00000000-0000-4000-8000-000000000001', online });

/** A full table that plays by itself on a fake clock. Seat n holds the token `t<n>`; seat 1 is the host. */
export class Table {
  now = 1_000;
  voice = true;
  readonly tokens: string[];
  constructor(public s: RoomState) {
    this.tokens = Object.keys(s.members).filter((t) => t !== 'screen');
  }
  static start(board: string, players: number, seed: number) {
    let s = newRoom('4821', '375', board, 't1', '玩家1', 'a1');
    for (let n = 2; n <= players; n++) s = addMember(s, `t${n}`, 'player', `玩家${n}`, `a${n}`);
    s = addMember(s, 'screen', 'screen');
    for (let n = 1; n <= players; n++) s = act(s, `t${n}`, { type: 'sit', seat: n });
    return new Table(act(s, 't1', { type: 'start' }, 0, seed));
  }
  do(token: string, a: Exclude<RoomAction, ClientMessage & { type: 'hello' | 'sound' | 'close' }>) {
    this.s = act(this.s, token, a, this.now);
  }
  view = (token: string) => viewFor(this.s, token, seen(...this.tokens));
  turn = (token: string) => this.view(token).game!.me!.turn;
  get stage() {
    return this.s.game!.stage;
  }
  /** Jumps to the end of the current stage. */
  wait() {
    this.now = this.s.game!.endsAt!;
    this.s = timeUp(this.s, this.now, this.voice);
  }
  waitFor(step: string, part: 'wake' | 'act' = 'act') {
    while (!(this.stage.kind === 'night' && this.stage.part === part && this.stage.step === step)) this.wait();
  }
  roleOf = (token: string) => this.view(token).game!.me!.cards[0]!.role;
  who = (role: string) => this.tokens.find((t) => this.roleOf(t) === role)!;
  seat = (token: string) => this.view(token).me.seat!;
}
