import { expect, type APIRequestContext, type Browser, type Page, type WebSocketRoute } from '@playwright/test';
import type { ClientMessage, RoomView, ServerMessage, Ticket } from '../../shared/protocol.ts';

const ORIGIN = process.env.ORIGIN ?? 'http://localhost:5174';

/** What a browser adds by itself. The server refuses changes without it. */
export const headers = { Origin: ORIGIN };

/** A phone without a browser, so that a full table is quick to set up. */
export class RawPhone {
  room!: RoomView;
  readonly errors: string[] = [];
  muted = 0;
  private ws!: WebSocket;
  private timer?: NodeJS.Timeout;
  constructor(readonly ticket: Ticket, private sound = false) {}

  async connect({ pings = true } = {}) {
    const url = `${ORIGIN.replace(/^http/, 'ws')}/api/rooms/${this.ticket.code}/ws`;
    const ws = new WebSocket(url, { headers } as unknown as string[]);
    this.ws = ws;
    ws.onmessage = (e) => {
      if (e.data === 'pong') return;
      const m = JSON.parse(e.data) as ServerMessage;
      if (m.type === 'room') this.room = m.room;
      if (m.type === 'muted') this.muted++;
      if (m.type === 'error') this.errors.push(m.error);
    };
    await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
    this.send({ type: 'hello', token: this.ticket.token });
    if (this.sound) this.send({ type: 'sound', on: true });
    if (pings) this.timer = setInterval(() => ws.readyState === WebSocket.OPEN && ws.send('ping'), 10_000);
    await expect.poll(() => this.room).toBeTruthy();
    return this;
  }
  send(m: ClientMessage) {
    this.ws.send(JSON.stringify(m));
  }
  drop() {
    clearInterval(this.timer);
    this.ws.close();
  }
  role = () => this.room.game!.me!.cards[0]!.role;
}

/** A game of 12 with a big screen as the voice. Phone 1 is the host. */
export async function rawTable(request: APIRequestContext) {
  const post = async (path: string, data: object) => (await (await request.post(path, { headers, data })).json()) as Ticket;
  const host = await new RawPhone(await post('/api/rooms', { board: 'classic', name: '玩家1', avatar: 'a1' })).connect();
  const { code, password } = host.room;
  const join = (data: object) => post(`/api/rooms/${code}/join`, { password, ...data });
  const screen = await new RawPhone(await join({ screen: true }), true).connect();
  const rest = await Promise.all(Array.from({ length: 11 }, async (_, i) => new RawPhone(await join({ name: `玩家${i + 2}`, avatar: 'a' })).connect()));
  const phones = [host, ...rest];
  phones.forEach((p, i) => p.send({ type: 'sit', seat: i + 1 }));
  host.send({ type: 'setSeconds', step: 'wolves', seconds: 20 });
  await expect.poll(() => host.room.seats.every((s) => s.name) && host.room.seconds.wolves === 20).toBe(true);
  host.send({ type: 'start' });
  await expect.poll(() => phones.every((p) => p.room.game)).toBe(true);
  return { code, password, host, screen, phones, nightfall: () => host.send({ type: 'nightfall' }) };
}

/** Opens a real page in place of a raw phone. */
export async function takeOver(browser: Browser, raw: RawPhone, kind: 'phone' | 'screen' = 'phone') {
  raw.drop();
  const page = await (await browser.newContext()).newPage();
  await page.addInitScript(([key, ticket]) => localStorage.setItem(key!, ticket!), [`ticket:${kind}`, JSON.stringify(raw.ticket)]);
  return page;
}

/** Lets a test cut the network without the page being told, as when a phone sleeps. */
export async function cable(page: Page) {
  const net = { cut: false, opened: 0 };
  await page.routeWebSocket(/\/ws$/, (ws: WebSocketRoute) => {
    net.opened++;
    if (net.cut) return;
    const server = ws.connectToServer();
    ws.onMessage((m) => { if (!net.cut) server.send(m); });
    server.onMessage((m) => { if (!net.cut) ws.send(m); });
  });
  return net;
}
