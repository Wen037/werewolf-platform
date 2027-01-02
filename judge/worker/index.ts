import type { ErrorCode } from '../shared/protocol.ts';
import { REVIEW_ID } from '../shared/review.ts';
import { AccountStore, type Account } from './account-store.ts';
import { accountOf, authRoute, canSignIn, signInWays } from './auth.ts';
import { EmailCodes } from './email-codes.ts';
import { networkOf } from './network.ts';
import { PictureStore } from './picture-store.ts';
import { pictureRoute } from './pictures.ts';
import { playerRoute } from './players.ts';
import { PostStore } from './post-store.ts';
import { postRoute } from './posts.ts';
import { randomBelow } from './random.ts';
import { ReviewStore } from './review-store.ts';
import { cleanName, isBlank } from './room-state.ts';
import type { Outcome, Room } from './room.ts';
import { securityTxt } from './security-txt.ts';

export { Room } from './room.ts';

type Rooms = DurableObjectNamespace<Room>;

const CREATE_ATTEMPTS = 20;
const BODY_LIMIT = 2000;
/** In bytes. The longest post, where one character can take four. */
const POST_LIMIT = 12_000;
/** In bytes. Everything a host adds to a review. */
const FILL_LIMIT = 60_000;

const STATUS: Partial<Record<ErrorCode, number>> = {
  noRoom: 404,
  wrongPassword: 403,
  tooManyTries: 429,
  tooManyRooms: 429,
  testRoom: 403,
  roomFull: 409,
  noFreeRoom: 503,
};

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/.well-known/security.txt') return securityTxt(Date.now());

    // Another site must not have its visitors' browsers open rooms or change anything here.
    if (!['GET', 'HEAD'].includes(request.method) && request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });

    const rooms = ctx.exports.Room;
    const ways = signInWays(env);
    const open = canSignIn(ways);
    const accounts = new AccountStore(env.DB);

    if (url.pathname === '/api/me' || url.pathname.startsWith('/api/auth/')) return authRoute(request, url, ways, accounts, new PictureStore(env.DB), new EmailCodes(env.DB), readBody);

    if (/^\/api\/(posts|comments|my-games)(\/|$)/.test(url.pathname)) {
      const account = open ? await accountOf(request, accounts) : null;
      return postRoute(request, url, account?.id ?? null, new PostStore(env.DB), (r) => readBody(r, POST_LIMIT));
    }

    if (/^\/api\/pictures(\/|$)/.test(url.pathname)) {
      const account = open && request.method === 'POST' ? await accountOf(request, accounts) : null;
      return pictureRoute(request, url, account?.id ?? null, new PictureStore(env.DB));
    }

    if (/^\/api\/players(\/|$)/.test(url.pathname)) return playerRoute(request, url, open ? await accountOf(request, accounts) : null, accounts, readBody);

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const body = await readBody(request);
      if (!body) return fail('badRequest');
      // There are only 9000 room numbers, and each room keeps one for hours.
      if (!(await env.NEW_ROOMS.limit({ key: networkOf(request) })).success) return fail('tooManyRooms');
      const account = open ? await accountOf(request, accounts) : null;
      const name = nameIn(body, account);
      const made = await createRoom(rooms, { ...body, name }, account?.id);
      // The room has accepted both, so they can be kept for next time.
      if (made.ok && account && !isBlank(name)) await accounts.saveProfile(account.id, cleanName(name), String(body.avatar));
      return reply(made);
    }

    if (url.pathname === '/api/history' && request.method === 'GET') {
      const account = open ? await accountOf(request, accounts) : null;
      const headers = { 'Cache-Control': 'no-store' };
      return account ? Response.json(await new ReviewStore(env.DB).history(account.id), { headers }) : new Response(null, { status: 401, headers });
    }

    const fill = /^\/api\/games\/([^/]+)\/fill$/.exec(url.pathname)?.[1];
    if (fill !== undefined) {
      const headers = { 'Cache-Control': 'no-store' };
      if (!REVIEW_ID.test(fill)) return new Response(null, { status: 404, headers });
      if (!['GET', 'PUT'].includes(request.method)) return new Response(null, { status: 405, headers });
      const reviews = new ReviewStore(env.DB);
      const account = open ? await accountOf(request, accounts) : null;
      if (!(await reviews.mayFill(fill, request.headers.get('X-Fill-Key'), account?.id ?? null))) return new Response(null, { status: 403, headers });
      if (request.method === 'GET') return new Response(null, { status: 204, headers });
      const body = await readBody(request, FILL_LIMIT);
      return new Response(null, { status: body && (await reviews.fill(fill, body.entries)) ? 204 : 400, headers });
    }

    if (url.pathname.startsWith('/api/games/') && request.method === 'GET') {
      const id = url.pathname.slice('/api/games/'.length);
      const review = REVIEW_ID.test(id) ? await new ReviewStore(env.DB).find(id) : null;
      // The host may still be adding to it.
      const fresh = review?.manual && Date.now() < review.manual.until + 600_000;
      return review ? Response.json(review, { headers: { 'Cache-Control': fresh ? 'no-store' : 'private, max-age=600' } }) : new Response(null, { status: 404 });
    }

    const match = /^\/api\/rooms\/(\d{4})(?:\/(join|ws))?$/.exec(url.pathname);
    if (!match) return new Response(null, { status: 404 });
    const room = () => rooms.getByName(match[1]!);
    const allowed = async (budget: RateLimit) => (await budget.limit({ key: networkOf(request) })).success;

    if (!match[2]) {
      // One network may only ask after so many rooms a minute, so the 9000 numbers cannot be scanned for live games.
      if (!(await allowed(env.ROOM_LOOKUPS))) return new Response(null, { status: 429 });
      return new Response(null, { status: (await room().exists()) ? 204 : 404 });
    }

    if (match[2] === 'join' && request.method === 'POST') {
      if (!(await allowed(env.ROOM_JOINS))) return new Response(null, { status: 429, headers: { 'Retry-After': '30' } });
      const body = await readBody(request);
      if (!body) return fail('badRequest');
      const account = open ? await accountOf(request, accounts) : null;
      const kind = body.screen === true ? 'screen' : 'player';
      return reply(await room().join(body.password, kind, nameIn(body, account), body.avatar, networkOf(request), account?.id, body.lang));
    }
    if (match[2] === 'ws' && request.headers.get('Upgrade') === 'websocket') {
      if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      if (!(await allowed(env.ROOM_CONNECTIONS))) return new Response(null, { status: 429 });
      return room().fetch(request);
    }
    return new Response(null, { status: 405 });
  },
} satisfies ExportedHandler<Env>;

/** Someone with an account plays under its name. */
const nameIn = (body: Record<string, unknown>, account: Account | null) => (account?.named ? account.name : body.name);

async function createRoom(rooms: Rooms, body: Record<string, unknown>, account?: number) {
  for (let i = 0; i < CREATE_ATTEMPTS; i++) {
    const code = String(1000 + randomBelow(9000));
    const made = await rooms.getByName(code).create(code, body.board, body.name, body.avatar, body.test === true, account, body.lang);
    if (made) return made;
  }
  return { ok: false, error: 'noFreeRoom' } as const;
}

async function readBody(request: Request, limit = BODY_LIMIT): Promise<Record<string, unknown> | null> {
  if (Number(request.headers.get('Content-Length') ?? Infinity) > limit) return null;
  try {
    const body: unknown = await request.json();
    return typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const reply = (o: Outcome<unknown>) => (o.ok ? Response.json(o.value) : fail(o.error));
const fail = (error: ErrorCode) => Response.json({ error }, { status: STATUS[error] ?? 400 });
