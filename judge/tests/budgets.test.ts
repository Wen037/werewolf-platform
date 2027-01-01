import { afterEach, expect, it, vi } from 'vitest';
import worker, { Room } from '../worker/index.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
afterEach(() => vi.useRealTimers());

it('counts each open connection separately and starts a new window at ten seconds', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const handle = vi.fn();
  const room = Object.assign(Object.create(Room.prototype), { said: new WeakMap(), handle });
  const socket = () => ({ readyState: WebSocket.OPEN, close: vi.fn(), send: vi.fn() });
  const a = socket(), b = socket();
  const send = (ws: ReturnType<typeof socket>) => room.webSocketMessage(ws, JSON.stringify({ type: 'ready' }));
  for (let i = 0; i < 60; i++) {
    await send(a);
    await send(b);
  }
  expect(handle).toHaveBeenCalledTimes(120);
  vi.setSystemTime(9999);
  await send(a);
  expect(a.close).toHaveBeenCalledWith(1008, 'too many messages');
  vi.setSystemTime(10000);
  await send(b);
  expect(b.close).not.toHaveBeenCalled();
  expect(handle).toHaveBeenCalledTimes(121);
});

it('uses independent network budgets for creating and looking up rooms', async () => {
  const denied = () => ({ limit: vi.fn(async () => ({ success: false })) });
  const env = { NEW_ROOMS: denied(), ROOM_LOOKUPS: denied() };
  const room = { exists: vi.fn(), create: vi.fn() };
  const ctx = { exports: { Room: { getByName: () => room } } };
  const url = 'http://localhost/api/rooms';
  const headers = { Origin: 'http://localhost', 'Content-Length': '2', 'CF-Connecting-IP': '192.0.2.1' };
  for (const request of [new Request(url, { method: 'POST', headers, body: '{}' }), new Request(url + '/1234', { headers })]) {
    expect((await worker.fetch(request as Parameters<typeof worker.fetch>[0], env as unknown as Env, ctx as unknown as ExecutionContext)).status).toBe(429);
  }
  for (const budget of Object.values(env)) {
    expect(budget.limit).toHaveBeenCalledExactlyOnceWith({ key: '192.0.2.1' });
  }
  expect(room.exists).not.toHaveBeenCalled();
  expect(room.create).not.toHaveBeenCalled();
});
