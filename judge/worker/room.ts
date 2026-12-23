import { DurableObject } from 'cloudflare:workers';
import type { ClientMessage, ErrorCode, ServerMessage, Ticket } from '../shared/protocol.ts';
import { addMember, applyAction, memberOf, newRoom, requireHost, RoomError, viewFor, type RoomState } from './room-state.ts';

const IDLE_MS = 12 * 60 * 60 * 1000;
/** People at one table share an IP address, so this has to allow for several typos at once. */
const WRONG_PASSWORDS_PER_MINUTE = 10;
const SOCKET_LIMIT = 80;
const MESSAGE_LIMIT = 2000;

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };

interface Tries {
  since: number;
  wrong: number;
}

/** One room. Each room code has its own object, so a room's messages are handled one at a time. */
export class Room extends DurableObject<Env> {
  private state: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>('room')) ?? null;
    });
  }

  async exists() {
    return this.state !== null;
  }

  /** Returns null when this code is already in use. */
  async create(code: string, board: unknown, name: unknown): Promise<Outcome<Ticket> | null> {
    if (this.state) return null;
    return outcome(async () => {
      const token = randomToken();
      const password = String(randomBelow(1000)).padStart(3, '0');
      await this.save(newRoom(code, password, board, token, name));
      return { code, token };
    });
  }

  async join(password: unknown, kind: 'player' | 'screen', name: unknown, ip: string): Promise<Outcome<Ticket>> {
    return outcome(async () => {
      const state = this.current();
      await this.checkPassword(state, password, ip);
      const token = randomToken();
      await this.save(addMember(state, token, kind, name));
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
      await this.handle(ws, parse(raw));
    } catch (e) {
      if (!(e instanceof RoomError)) throw e;
      send(ws, { type: 'error', error: e.code });
      if (e.code === 'signedOut') ws.close(1000, 'signed out');
    }
  }

  override async webSocketClose(ws: WebSocket) {
    if (this.state && tokenOf(ws)) this.broadcast(ws);
  }

  override async webSocketError(ws: WebSocket) {
    if (this.state && tokenOf(ws)) this.broadcast(ws);
  }

  override async alarm() {
    if (this.ctx.getWebSockets().some((ws) => tokenOf(ws))) await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    else await this.destroy();
  }

  private async handle(ws: WebSocket, m: ClientMessage) {
    const state = this.current();
    if (m.type === 'hello') {
      memberOf(state, m.token);
      ws.serializeAttachment({ token: m.token });
      this.broadcast();
      return;
    }

    const token = tokenOf(ws);
    if (!token) throw new RoomError('signedOut');
    if (m.type === 'close') {
      requireHost(memberOf(state, token));
      await this.destroy();
      return;
    }
    await this.save(applyAction(state, token, m));
    if (m.type === 'leave') this.dropSockets(token);
    this.broadcast();
  }

  private current(): RoomState {
    if (!this.state) throw new RoomError('noRoom');
    return this.state;
  }

  private async save(next: RoomState) {
    this.state = next;
    await this.ctx.storage.put('room', next);
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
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
      if (tokenOf(ws) !== token) continue;
      ws.serializeAttachment(null);
      ws.close(1000, 'left');
    }
  }

  /** Sends each device its own view. A socket that is closing no longer counts as online. */
  private broadcast(closing?: WebSocket) {
    const state = this.current();
    const live = this.ctx.getWebSockets().filter((ws) => ws !== closing && tokenOf(ws));
    const online = new Set(live.map((ws) => tokenOf(ws)!));
    for (const ws of live) send(ws, { type: 'room', room: viewFor(state, tokenOf(ws)!, online) });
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

function parse(raw: string | ArrayBuffer): ClientMessage {
  if (typeof raw !== 'string' || raw.length > MESSAGE_LIMIT) throw new RoomError('badRequest');
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    throw new RoomError('badRequest');
  }
  if (!isClientMessage(m)) throw new RoomError('badRequest');
  return m;
}

function isClientMessage(m: unknown): m is ClientMessage {
  if (typeof m !== 'object' || m === null || !('type' in m)) return false;
  const fields = m as Record<string, unknown>;
  switch (fields.type) {
    case 'hello':
      return typeof fields.token === 'string';
    case 'sit':
    case 'clearSeat':
      return typeof fields.seat === 'number';
    case 'setBoard':
      return typeof fields.board === 'string';
    case 'stand':
    case 'leave':
    case 'close':
      return true;
    default:
      return false;
  }
}

const tokenOf = (ws: WebSocket) => (ws.deserializeAttachment() as { token: string } | null)?.token;

function send(ws: WebSocket, m: ServerMessage) {
  try {
    ws.send(JSON.stringify(m));
  } catch {
    // The phone went away between the check and the send. It gets a fresh view when it reconnects.
  }
}

function randomToken() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomBelow(n: number) {
  const limit = Math.floor(2 ** 32 / n) * n;
  for (;;) {
    const x = crypto.getRandomValues(new Uint32Array(1))[0]!;
    if (x < limit) return x % n;
  }
}
