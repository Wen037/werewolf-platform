import { DurableObject } from 'cloudflare:workers';
import type { ClientMessage, Envelope, ErrorCode, ServerMessage, Ticket } from '../shared/protocol.ts';
import { RoomError } from './errors.ts';
import { joinWaitSeconds } from './join-limit.ts';
import { closesAt, stamp } from './lifetime.ts';
import { parseMessage } from './parse.ts';
import { randomBelow, randomSeed, randomToken } from './random.ts';
import {
  addMember, applyAction, lineRead, memberOf, migrate, newRoom, once, requireHost, timeUp, voiceBack, watchesOnly, type Presence, type RoomState,
} from './room-state.ts';
import { finishedGame, ReviewStore } from './review-store.ts';
import { deviceView, isTestAction, newTestRoom, testAction, testTimeUp, watch, type Viewer } from './test-room.ts';

/** An open page asks for a sign of life every 5 seconds. One that stopped asking is locked, closed or out of reach. */
const SILENT_MS = 16_000;
const SWEEP_MS = 30_000;
/** Once an address has waited out its penalty and then stayed quiet this long, its wrong count is forgotten. */
const TRIES_GRACE_MS = 5 * 60_000;
/** Pages one person can have open. Without this, one of them could open so many that nobody else gets back in. */
const PAGES_EACH = 4;
/** Connections that have not said who they are. A page does so at once, so few are ever waiting. */
const STRANGER_LIMIT = 20;
/** One connection may send this many messages in ten seconds. Messages cost from the daily allowance, and no rule at the edge can see them. */
const MESSAGES = 60;
const MESSAGES_MS = 10_000;

export type Outcome<T> = { ok: true; value: T } | { ok: false; error: ErrorCode };

interface Tries {
  /** When the latest wrong password came in. */
  last: number;
  wrong: number;
}
/** Kept with the socket, so it survives when Cloudflare puts the room to sleep. */
interface Device extends Viewer {
  sound: boolean;
  page?: string;
  /** When it signed in. */
  since?: number;
}

/** One room. Each room code has its own object, so a room's messages are handled one at a time. */
export class Room extends DurableObject<Env> {
  private state: RoomState | null = null;
  /** Since when nobody is connected. */
  private empty: number | null = null;
  private keeping = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      const saved = await ctx.storage.get<RoomState>('room');
      const state = saved ? migrate(saved) : null;
      // A room from before rooms had a time limit gets its three hours from now.
      this.empty = (await ctx.storage.get<number | null>('empty')) ?? null;
      this.state = state && state.opened === undefined ? stamp(null, state, Date.now()) : state;
      if (this.state && this.state !== saved) await ctx.storage.put('room', this.state);
      if (saved && !this.state) await ctx.storage.deleteAll();
    });
  }

  async exists() {
    return this.state !== null;
  }

  /** Returns null when this code is already in use. */
  async create(code: string, board: unknown, name: unknown, avatar: unknown, test: boolean, account?: number, lang?: unknown): Promise<Outcome<Ticket> | null> {
    if (this.state) return null;
    return outcome(async () => {
      const token = randomToken();
      const password = String(randomBelow(1000)).padStart(3, '0');
      await this.save((test ? newTestRoom : newRoom)(code, password, board, token, name, avatar, account, lang));
      return { code, token };
    });
  }

  async join(password: unknown, kind: 'player' | 'screen', name: unknown, avatar: unknown, ip: string, account?: number, lang?: unknown): Promise<Outcome<Ticket>> {
    return outcome(async () => {
      const state = this.current();
      await this.checkPassword(state, password, ip);
      const token = randomToken();
      await this.save(addMember(state, token, kind, name, avatar, account, this.presence().online, lang));
      this.dropStrangers();
      return { code: state.code, token };
    });
  }

  override async fetch(): Promise<Response> {
    if (!this.state) return new Response(null, { status: 404 });
    // Connecting needs no password, so silent connections must never keep the players out: the oldest one goes.
    const opened = (ws: WebSocket) => Number(this.ctx.getTags(ws)[0] ?? 0);
    const strangers = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN && !deviceOf(ws)).sort((a, b) => opened(a) - opened(b));
    for (const ws of strangers.slice(0, Math.max(0, strangers.length + 1 - STRANGER_LIMIT))) ws.close(1008, 'silent');
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [String(Date.now())]);
    return new Response(null, { status: 101, webSocket: client });
  }

  private readonly said = new WeakMap<WebSocket, { since: number; count: number }>();

  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (ws.readyState !== WebSocket.OPEN) return;
    const now = Date.now();
    const recent = this.said.get(ws);
    const said = recent && now - recent.since < MESSAGES_MS ? recent : { since: now, count: 0 };
    this.said.set(ws, said);
    if (++said.count > MESSAGES) return ws.close(1008, 'too many messages');
    let id: string | undefined;
    try {
      const m = parseMessage(raw);
      id = m.id;
      await this.handle(ws, m);
      if (id !== undefined) send(ws, { type: 'done', id });
    } catch (e) {
      if (!(e instanceof RoomError)) throw e;
      send(ws, { type: 'error', error: e.code, id });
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
    if (Date.now() >= closesAt(this.state, this.devices().length ? null : this.empty)) {
      await this.keepGame();
      return this.destroy();
    }
    const endsAt = this.state.game?.endsAt;
    if (endsAt) {
      // Alarms can fire a little early.
      if (Date.now() < endsAt) return this.ctx.storage.setAlarm(endsAt);
      this.dropSilent();
      const before = this.state;
      const presence = this.presence();
      await this.save(before.test ? testTimeUp(before, this.devices(), this.outside()) : timeUp(before, Date.now(), presence.voice));
      this.sendChanges(before, presence);
      await this.keepGame();
      return;
    }
    this.dropSilent();
    await this.keepGame();
    await this.wakeLater();
  }

  private async handle(ws: WebSocket, m: ClientMessage & Envelope) {
    const before = this.current();
    const presence = this.presence();
    if (m.type === 'hello') {
      // Simulated players have no device, so their names cannot be used to sign in.
      if (memberOf(before, m.token).bot) throw new RoomError('signedOut');
      // The page's previous connection may look alive for a while after the network dropped it.
      if (m.page !== undefined) for (const old of this.devices()) if (old.page === m.page && old.token === m.token && old.ws !== ws) drop(old.ws, 'reconnected');
      const others = this.devices().filter((d) => d.token === m.token && d.ws !== ws).sort((a, b) => (a.since ?? 0) - (b.since ?? 0));
      for (const old of others.slice(0, Math.max(0, others.length + 1 - PAGES_EACH))) drop(old.ws, 'too many pages');
      setDevice(ws, { token: m.token, sound: false, watching: null, page: m.page, since: Date.now() });
      if (!before.game?.endsAt) await this.wakeLater();
      this.sendChanges(before, presence);
      this.sendView(ws);
      return;
    }

    const device = deviceOf(ws);
    if (!device) throw new RoomError('signedOut');
    const watcher = watchesOnly(memberOf(before, device.token));
    if (m.type === 'sound') {
      // Two voices would echo. The last one to be tapped wins, and a page that comes back does not interrupt it.
      const others = m.on && !watcher ? this.devices().filter((d) => d.ws !== ws && this.speaks(d)) : [];
      if (others.length && !m.take) {
        setDevice(ws, { ...device, sound: false });
        send(ws, { type: 'muted' });
        this.sendChanges(before, presence);
        return;
      }
      for (const { ws: other, ...was } of others) {
        setDevice(other, { ...was, sound: false });
        send(other, { type: 'muted' });
      }
      setDevice(ws, { ...device, sound: m.on });
      const next = m.on && !watcher ? voiceBack(before, Date.now()) : before;
      if (next !== before) await this.save(next);
      this.sendChanges(before, presence);
      return;
    }
    if (m.type === 'said') {
      const next = device.sound && !watcher ? lineRead(before, m.at, Date.now()) : before;
      if (next !== before) await this.save(next);
      this.sendChanges(before, presence);
      return;
    }
    if (m.type === 'close') {
      requireHost(memberOf(before, device.token));
      if (before.game?.stage.kind === 'night') throw new RoomError('notNow');
      await this.destroy();
      return;
    }
    if (m.type === 'watch') {
      await this.save(watch(before, device, m.seat));
      setDevice(ws, { ...device, watching: m.seat });
      this.sendView(ws);
      return;
    }
    const next = once(before, m, () => {
      if (before.test) return testAction(before, device, m, this.devices(), this.outside());
      if (isTestAction(m)) throw new RoomError('badRequest');
      return applyAction(before, device.token, m, this.outside());
    });
    if (next !== before) await this.save(next);
    this.dropStrangers();
    this.sendChanges(before, presence);
    await this.keepGame();
  }

  private gone(ws: WebSocket) {
    const device = deviceOf(ws);
    if (!this.state || !device) return;
    setDevice(ws, null);
    // Cloudflare may have taken this socket off its list already, so add the device back to see what changed.
    this.sendChanges(this.state, this.presenceOf([...this.devices(), device]));
  }

  private current(): RoomState {
    if (!this.state) throw new RoomError('noRoom');
    return this.state;
  }

  /** A room with nobody connected sleeps until it is time to close: everyone's phone may be locked, or a deploy just cut every connection. */
  private async wakeLater() {
    const used = this.devices().length > 0;
    if (used !== (this.empty === null)) {
      this.empty = used ? null : Date.now();
      await this.ctx.storage.put('empty', this.empty);
    }
    const end = closesAt(this.current(), this.empty);
    await this.ctx.storage.setAlarm(used ? Math.min(end, Date.now() + SWEEP_MS) : end);
  }

  private async save(changed: RoomState) {
    const next = stamp(this.state, changed, Date.now());
    this.state = next;
    await this.ctx.storage.put('room', next);
    if (next.game?.endsAt) await this.ctx.storage.setAlarm(next.game.endsAt);
    else await this.wakeLater();
  }

  /** Stores a finished game for its review page. When the database is away, the next alarm tries again. */
  private async keepGame() {
    const finished = this.state && finishedGame(this.state);
    if (!finished || this.keeping) return;
    this.keeping = true;
    try {
      await new ReviewStore(this.env.DB).add(finished);
    } catch (e) {
      console.error('Could not store a finished game', e);
      return;
    } finally {
      this.keeping = false;
    }
    // The host may have started the next game in the meantime.
    const before = this.state;
    if (before?.game?.id !== finished.id) return;
    await this.save({ ...before, game: { ...before.game, kept: true } });
    this.sendChanges(before, this.presence());
  }

  private async destroy() {
    this.state = null;
    this.empty = null;
    for (const ws of this.ctx.getWebSockets()) {
      send(ws, { type: 'closed' });
      ws.close(1000, 'room closed');
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  /** Someone left, or a new phone took their place. */
  private dropStrangers() {
    for (const { ws, token } of this.devices()) {
      if (Object.hasOwn(this.current().members, token)) continue;
      send(ws, { type: 'error', error: 'signedOut' });
      drop(ws, 'left');
    }
  }

  private dropSilent() {
    const was = this.presence();
    const silent = this.devices().filter(({ ws, since = 0 }) => {
      const heard = Math.max(since, this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0);
      return Date.now() - heard > SILENT_MS;
    });
    for (const { ws } of silent) drop(ws, 'silent');
    if (silent.length) this.sendChanges(this.current(), was);
  }

  private devices() {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const device = deviceOf(ws);
      return device ? [{ ws, ...device }] : [];
    });
  }

  private outside() {
    return { now: Date.now(), seed: randomSeed, id: () => crypto.randomUUID(), online: this.presence().online };
  }

  /** Is the judge's voice. The game waits for it and follows it, so someone who only watches does not count. */
  private speaks(d: Device): boolean {
    const member = this.state?.members[d.token];
    return d.sound && !!member && !watchesOnly(member);
  }

  private presenceOf(devices: Device[]): Presence {
    return {
      online: new Set(devices.map((d) => d.token)),
      voice: devices.some((d) => this.speaks(d)),
    };
  }

  private presence(): Presence {
    return this.presenceOf(this.devices());
  }

  /**
   * Sends a new view only to devices whose own view changed. A message to everyone whenever somebody acts
   * at night would tell a player watching the network that the role is still alive.
   */
  private sendChanges(before: RoomState, was: Presence) {
    const state = this.current();
    const presence = this.presence();
    for (const { ws, ...device } of this.devices()) {
      const room = deviceView(state, device, presence);
      const same = Object.hasOwn(before.members, device.token) && JSON.stringify(deviceView(before, device, was)) === JSON.stringify(room);
      if (!same) send(ws, { type: 'room', room, now: Date.now() });
    }
  }

  private sendView(ws: WebSocket) {
    send(ws, { type: 'room', room: deviceView(this.current(), deviceOf(ws)!, this.presence()), now: Date.now() });
  }

  private async checkPassword(state: RoomState, password: unknown, ip: string) {
    const key = `tries:${ip}`;
    const now = Date.now();
    const saved = await this.ctx.storage.get<Tries>(key);
    // The count is forgotten once this address has waited out its penalty and then stayed quiet a while,
    // so an honest player who gives up and comes back later starts fresh, while a steady guesser never resets.
    const quiet = saved ? now - saved.last >= joinWaitSeconds(saved.wrong) * 1000 + TRIES_GRACE_MS : true;
    const tries = saved && !quiet ? saved : { last: 0, wrong: 0 };
    // The more it has got wrong, the longer this address must wait before another try.
    if (now - tries.last < joinWaitSeconds(tries.wrong) * 1000) throw new RoomError('tooManyTries');
    if (password === state.password) {
      if (saved) await this.ctx.storage.delete(key);
      return;
    }
    await this.ctx.storage.put(key, { last: now, wrong: tries.wrong + 1 });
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

const deviceOf = (ws: WebSocket) => ws.deserializeAttachment() as Device | null;
const setDevice = (ws: WebSocket, device: Device | null) => ws.serializeAttachment(device);
function drop(ws: WebSocket, why: string) {
  setDevice(ws, null);
  ws.close(1000, why);
}

function send(ws: WebSocket, m: ServerMessage) {
  try {
    ws.send(JSON.stringify(m));
  } catch {
    // The phone went away between the check and the send. It gets a fresh view when it reconnects.
  }
}
