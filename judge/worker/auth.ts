import { NAME_MAX, type Me } from '../shared/protocol.ts';
import { DOMAIN } from '../shared/site.ts';
import { SESSION_DAYS, type Account, type AccountStore } from './account-store.ts';
import { finish, start, type Attempt, type GoogleKeys } from './google.ts';
import { randomToken } from './random.ts';
import { RoomError } from './errors.ts';
import { cleanAvatar, cleanName } from './room-state.ts';

const SESSION = '__Secure-session';
/** `__Host-` cookies can only be set by this exact address over HTTPS. */
const ATTEMPT = '__Host-login';
const ATTEMPT_SECONDS = 600;

/** Signing in is off until both keys are set. */
export function googleKeys(env: Env): GoogleKeys | null {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret } = env;
  return id && secret ? { id, secret } : null;
}

export async function accountOf(request: Request, accounts: AccountStore): Promise<Account | null> {
  const session = readCookie(request, SESSION);
  return session ? accounts.find(session) : null;
}

/** Handles /api/me and /api/auth/*. */
export async function authRoute(request: Request, url: URL, keys: GoogleKeys | null, accounts: AccountStore, readBody: (r: Request) => Promise<Record<string, unknown> | null>): Promise<Response> {
  switch (`${request.method} ${url.pathname}`) {
    case 'GET /api/me': {
      const account = keys && (await accountOf(request, accounts));
      const me: Me = { signIn: keys !== null, account: account && { name: account.name, avatar: account.avatar } };
      return Response.json(me, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'PUT /api/me': {
      if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      const account = keys && (await accountOf(request, accounts));
      if (!account) return Response.json({ error: 'signInFirst' }, { status: 401 });
      try {
        const body = await readBody(request);
        await accounts.rename(account.id, cleanName(body?.name), cleanAvatar(body?.avatar));
        return new Response(null, { status: 204 });
      } catch (e) {
        if (e instanceof RoomError) return Response.json({ error: e.code }, { status: 400 });
        throw e;
      }
    }
    case 'GET /api/auth/google': {
      if (!keys) break;
      const { url: google, attempt } = await start(keys, url.origin, url.searchParams.get('to') ?? '/');
      return redirect(google, cookie(ATTEMPT, encodeURIComponent(JSON.stringify(attempt)), ATTEMPT_SECONDS));
    }
    case 'GET /api/auth/google/callback': {
      if (!keys) break;
      const attempt = readAttempt(request);
      const who = await finish(keys, url, attempt);
      if (!who) return redirect('/?signIn=failed', cookie(ATTEMPT, '', 0));
      const name = [...who.name.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_MAX).join('').trim();
      const session = await accounts.signIn(who.id, name, randomToken().slice(0, 12));
      return redirect(attempt!.to, cookie(ATTEMPT, '', 0), sessionCookie(url, session, SESSION_DAYS * 24 * 60 * 60));
    }
    case 'POST /api/auth/logout': {
      if (!keys) break;
      const session = readCookie(request, SESSION);
      if (session) await accounts.signOut(session);
      return new Response(null, { status: 204, headers: { 'Set-Cookie': sessionCookie(url, '', 0) } });
    }
  }
  return new Response(null, { status: 404 });
}

function readAttempt(request: Request): Attempt | null {
  try {
    return JSON.parse(decodeURIComponent(readCookie(request, ATTEMPT) ?? 'null'));
  } catch {
    return null;
  }
}

function readCookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get('Cookie') ?? '').split('; ')) if (part.startsWith(`${name}=`)) return part.slice(name.length + 1) || null;
  return null;
}

const cookie = (name: string, value: string, seconds: number) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

/** Shared by werewolf.sg and judge.werewolf.sg, so people sign in once. */
const sessionCookie = (url: URL, value: string, seconds: number) =>
  cookie(SESSION, value, seconds) + (`.${url.hostname}`.endsWith(`.${DOMAIN}`) ? `; Domain=${DOMAIN}` : '');

function redirect(to: string, ...cookies: string[]): Response {
  const headers = new Headers({ Location: to, 'Cache-Control': 'no-store' });
  for (const c of cookies) headers.append('Set-Cookie', c);
  return new Response(null, { status: 302, headers });
}
