import type { ErrorCode } from '../shared/protocol.ts';
import { randomBelow } from './random.ts';
import type { Outcome, Room } from './room.ts';

export { Room } from './room.ts';

type Rooms = DurableObjectNamespace<Room>;

const CREATE_ATTEMPTS = 20;
const BODY_LIMIT = 2000;

const STATUS: Partial<Record<ErrorCode, number>> = {
  noRoom: 404,
  wrongPassword: 403,
  tooManyTries: 429,
  testRoom: 403,
  roomFull: 409,
  noFreeRoom: 503,
};

export default {
  async fetch(request, _env, ctx): Promise<Response> {
    const url = new URL(request.url);
    const rooms = ctx.exports.Room;

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const body = await readBody(request);
      return body ? reply(await createRoom(rooms, body)) : fail('badRequest');
    }

    const match = /^\/api\/rooms\/(\d{4})(?:\/(join|ws))?$/.exec(url.pathname);
    if (!match) return new Response(null, { status: 404 });
    const room = rooms.getByName(match[1]!);

    if (!match[2]) return new Response(null, { status: (await room.exists()) ? 204 : 404 });

    if (match[2] === 'join' && request.method === 'POST') {
      const body = await readBody(request);
      if (!body) return fail('badRequest');
      const kind = body.screen === true ? 'screen' : 'player';
      return reply(await room.join(body.password, kind, body.name, request.headers.get('CF-Connecting-IP') ?? 'local'));
    }
    if (match[2] === 'ws' && request.headers.get('Upgrade') === 'websocket') {
      if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      return room.fetch(request);
    }
    return new Response(null, { status: 405 });
  },
} satisfies ExportedHandler<Env>;

async function createRoom(rooms: Rooms, body: Record<string, unknown>) {
  for (let i = 0; i < CREATE_ATTEMPTS; i++) {
    const code = String(1000 + randomBelow(9000));
    const made = await rooms.getByName(code).create(code, body.board, body.name, body.test === true);
    if (made) return made;
  }
  return { ok: false, error: 'noFreeRoom' } as const;
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('Content-Length') ?? Infinity) > BODY_LIMIT) return null;
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const reply = (o: Outcome<unknown>) => (o.ok ? Response.json(o.value) : fail(o.error));
const fail = (error: ErrorCode) => Response.json({ error }, { status: STATUS[error] ?? 400 });
