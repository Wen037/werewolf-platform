import { CATEGORIES, type BoardError, type Category } from '../shared/posts.ts';
import { REVIEW_ID } from '../shared/review.ts';
import { BoardRefusal, cleanBody, cleanComment, cleanTitle, PostStore } from './post-store.ts';

const STATUS: Record<BoardError, number> = { badRequest: 400, signInFirst: 401, playing: 403, banned: 403, tooFast: 429, full: 409, gone: 404 };

type Body = Record<string, unknown>;

/** Handles /api/posts, /api/comments and /api/my-games. `account` is null for someone who is not signed in. */
export async function postRoute(request: Request, url: URL, account: number | null, store: PostStore, readBody: (r: Request) => Promise<Body | null>): Promise<Response> {
  try {
    const answer = request.method === 'GET' ? await read(url, account, store) : await write(request, url, account, store, readBody);
    return answer === null ? new Response(null, { status: 404 }) : Response.json(answer, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof BoardRefusal) return Response.json({ error: e.code }, { status: STATUS[e.code] });
    throw e;
  }
}

async function read(url: URL, account: number | null, store: PostStore): Promise<object | null> {
  if (url.pathname === '/api/my-games') return account === null ? [] : store.gamesOf(account);
  if (url.pathname === '/api/posts') {
    const { category, sort, after } = Object.fromEntries(url.searchParams);
    return store.list(account, isCategory(category) ? category : null, sort === 'top' ? 'top' : 'new', numberIn(after));
  }
  const id = numberIn(/^\/api\/posts\/(\d+)$/.exec(url.pathname)?.[1]);
  return id === null ? null : store.find(account, id);
}

async function write(request: Request, url: URL, account: number | null, store: PostStore, readBody: (r: Request) => Promise<Body | null>): Promise<object | null> {
  // Only this site's own pages may write with somebody's sign-in.
  if (request.headers.get('Origin') !== url.origin) throw new BoardRefusal('badRequest');
  if (account === null) throw new BoardRefusal('signInFirst');
  const [, kinds, number, part] = /^\/api\/(posts|comments)(?:\/(\d+)(?:\/(like|comments))?)?$/.exec(url.pathname) ?? [];
  const kind = kinds === 'posts' ? 'post' : 'comment';
  const id = numberIn(number);

  switch (`${request.method} ${id === null ? kinds : part ?? 'one'}`) {
    case 'POST posts': {
      const { category, title: rawTitle, body: rawBody, game = null } = await bodyOf(request, readBody);
      const title = cleanTitle(rawTitle);
      const body = cleanBody(rawBody);
      if (!isCategory(category) || title === null || body === null || !(game === null || (typeof game === 'string' && REVIEW_ID.test(game)))) throw new BoardRefusal('badRequest');
      return { id: await store.addPost(account, category, title, body, game) };
    }
    case 'POST comments': {
      if (kind !== 'post' || id === null) return null;
      const { body: raw, replyTo = null } = await bodyOf(request, readBody);
      const body = cleanComment(raw);
      if (body === null || !(replyTo === null || Number.isSafeInteger(replyTo))) throw new BoardRefusal('badRequest');
      return { id: await store.addComment(account, id, body, replyTo as number | null) };
    }
    case 'PUT like':
    case 'DELETE like':
      await store.like(kind, account, id!, request.method === 'PUT');
      return {};
    case 'DELETE one':
      await store.remove(kind, account, id!);
      return {};
  }
  return null;
}

async function bodyOf(request: Request, readBody: (r: Request) => Promise<Body | null>): Promise<Body> {
  const body = await readBody(request);
  if (!body) throw new BoardRefusal('badRequest');
  return body;
}

const isCategory = (v: unknown): v is Category => CATEGORIES.includes(v as Category);
const numberIn = (v: string | undefined): number | null => (v !== undefined && /^\d{1,15}$/.test(v) ? Number(v) : null);
