import { DurableObject } from 'cloudflare:workers';
import type { ErrorCode, ServerMessage, Ticket } from '../shared/protocol.ts';
import { RoomError } from './errors.ts';
import { parseMessage } from './parse.ts';
import { randomBelow, randomSeed, randomToken } from './random.ts';
import {
  addMember, applyAction, memberOf, newRoom, requireHost, STATE_VERSION, timeUp, viewFor, type Presence, type RoomState,
} from './room-state.ts';

const IDLE_MS = 12 * 60 * 60 * 1000;
/** People at one table share an IP address, so this has to allow for several typos at once. */
const WRONG_PASSWORDS_PER_MINUTE = 10;
const SOCKET_LIMIT = 80;

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };

interface Tries {
  since: number;
  wrong: number;
}
/** Kept with the socket, so it survives when Cloudflare puts the room to sleep. */
interface Device {
  token: string;
  sound: boolean;
}

/** One room. Each room code has its own object, so a room's messages are handled one at a time. */
export class Room extends DurableObject<Env> {
  private state: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<RoomState>('room');
      if (saved && saved.version !== STATE_VERSION) await ctx.storage.deleteAll();
      else this.state = saved ?? null;
    });
  }

  async exists() {
    return this.state !== null;
  }

  /** Returns null when this code is already in use. */
  async create(code: string, board: unknown, name: unknown, avatar: unknown): Promise<Outcome<Ticket> | null> {
    if (this.state) return null;
    return outcome(async () => {
      const token = randomToken();
      const password = String(randomBelow(1000)).padStart(3, '0');
      await this.save(newRoom(code, password, board, token, name, avatar));
      return { code, token };
    });
  }

  async join(password: unknown, kind: 'player' | 'screen', name: unknown, avatar: unknown, ip: string): Promise<Outcome<Ticket>> {
    return outcome(async () => {
      const state = this.current();
      await this.checkPassword(state, password, ip);
      const token = randomToken();
      await this.save(addMember(state, token, kind, name, avatar));
      return { code: state.code, token };
    });
  }

  override async fetch(): Promise<Response> {
    if (!this.state) return new Response(null, { status: 404 });
    if (this.ctx.getWebSockets().length >= SOCKET_LIMIT) return new Response(null, { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    try {
      await this.handle(ws, raw);
    } catch (e) {
      if (!(e instanceof RoomError)) throw e;
      send(ws, { type: 'error', error: e.code });
      if (e.code === 'signedOut') ws.close(1000, 'signed out');
    }
  }

  override async webSocketClose(ws: WebSocket) {
    this.gone(ws);
  }

  override async webSocketError(ws: WebSocket) {
    this.gone(ws);
  }

  override async alarm() {
    if (!this.state) return;
    const before = this.state;
    const endsAt = before.game?.endsAt;
    if (endsAt) {
      // Alarms can fire a little early.
      if (Date.now() < endsAt) return this.ctx.storage.setAlarm(endsAt);
      const presence = this.presence();
      await this.save(timeUp(before, Date.now()));
      this.sendChanges(before, presence);
    } else if (this.devices().length) await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    else await this.destroy();
  }

  private async handle(ws: WebSocket, raw: string | ArrayBuffer) {
    const m = parseMessage(raw);
    const before = this.current();
    const presence = this.presence();
    if (m.type === 'hello') {
      memberOf(before, m.token);
      setDevice(ws, { token: m.token, sound: false });
      this.sendChanges(before, presence);
      this.sendView(ws);
      return;
    }

    const device = deviceOf(ws);
    if (!device) throw new RoomError('signedOut');
    if (m.type === 'sound') {
      setDevice(ws, { ...device, sound: m.on });
      this.sendChanges(before, presence);
      return;
    }
    if (m.type === 'close') {
      requireHost(memberOf(before, device.token));
      if (before.game?.stage.kind === 'night') throw new RoomError('notNow');
      await this.destroy();
      return;
    }
    await this.save(applyAction(before, device.token, m, { now: Date.now(), seed: randomSeed }));
    if (m.type === 'leave') this.dropSockets(device.token);
    this.sendChanges(before, presence);
  }

  private gone(ws: WebSocket) {
    const device = deviceOf(ws);
    if (!this.state || !device) return;
    setDevice(ws, null);
    // Cloudflare may have taken this socket off its list already, so add the device back to see what changed.
    this.sendChanges(this.state, presenceOf([...this.devices(), device]));
  }

  private current(): RoomState {
    if (!this.state) throw new RoomError('noRoom');
    return this.state;
  }

  private async save(next: RoomState) {
    this.state = next;
    await this.ctx.storage.put('room', next);
    await this.ctx.storage.setAlarm(next.game?.endsAt ?? Date.now() + IDLE_MS);
  }

  private async destroy() {
    this.state = null;
    for (const ws of this.ctx.getWebSockets()) {
      send(ws, { type: 'closed' });
      ws.close(1000, 'room closed');
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  private dropSockets(token: string) {
    for (const ws of this.ctx.getWebSockets()) {
      if (deviceOf(ws)?.token !== token) continue;
      setDevice(ws, null);
      ws.close(1000, 'left');
    }
  }

  private devices() {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const device = deviceOf(ws);
      return device ? [{ ws, ...device }] : [];
    });
  }

  private presence(): Presence {
    return presenceOf(this.devices());
  }

  /**
   * Sends a new view only to devices whose own view changed. A message to everyone whenever somebody acts
   * at night would tell a player watching the network that the role is still alive.
   */
  private sendChanges(before: RoomState, was: Presence) {
    const state = this.current();
    const presence = this.presence();
    for (const { ws, token } of this.devices()) {
      const room = viewFor(state, token, presence);
      const same = Object.hasOwn(before.members, token) && JSON.stringify(viewFor(before, token, was)) === JSON.stringify(room);
      if (!same) send(ws, { type: 'room', room, now: Date.now() });
    }
  }

  private sendView(ws: WebSocket) {
    send(ws, { type: 'room', room: viewFor(this.current(), deviceOf(ws)!.token, this.presence()), now: Date.now() });
  }

  private async checkPassword(state: RoomState, password: unknown, ip: string) {
    const key = `tries:${ip}`;
    const saved = await this.ctx.storage.get<Tries>(key);
    const tries = saved && Date.now() - saved.since < 60_000 ? saved : { since: Date.now(), wrong: 0 };
    if (tries.wrong >= WRONG_PASSWORDS_PER_MINUTE) throw new RoomError('tooManyTries');
    if (password === state.password) return;
    await this.ctx.storage.put(key, { ...tries, wrong: tries.wrong + 1 });
    throw new RoomError('wrongPassword');
  }
}

async function outcome<T>(run: () => Promise<T>): Promise<Outcome<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (e) {
    if (e instanceof RoomError) return { ok: false, error: e.code };
    throw e;
  }
}

const presenceOf = (devices: Device[]): Presence => ({
  online: new Set(devices.map((d) => d.token)),
  voice: devices.some((d) => d.sound),
});
const deviceOf = (ws: WebSocket) => ws.deserializeAttachment() as Device | null;
const setDevice = (ws: WebSocket, device: Device | null) => ws.serializeAttachment(device);

function send(ws: WebSocket, m: ServerMessage) {
  try {
    ws.send(JSON.stringify(m));
  } catch {
    // The phone went away between the check and the send. It gets a fresh view when it reconnects.
  }
}
