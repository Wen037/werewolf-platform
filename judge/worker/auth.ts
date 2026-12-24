import { characters } from '../shared/avatar.ts';
import { NAME_MAX, type EmailError, type Me } from '../shared/protocol.ts';
import { DOMAIN, safePath } from '../shared/site.ts';
import { SESSION_DAYS, type Account, type AccountStore } from './account-store.ts';
import { cleanEmail, CODE_MINUTES, type EmailCodes } from './email-codes.ts';
import { fetchPicture, finish, start, type Attempt, type GoogleKeys } from './google.ts';
import { isHuman } from './human.ts';
import { sendCode, sendSignedIn, sendWarning } from './mail.ts';
import type { PictureStore } from './picture-store.ts';
import { randomBelow } from './random.ts';
import { RoomError } from './errors.ts';
import { cleanAvatar, cleanName } from './room-state.ts';

const SESSION = '__Secure-session';
/** `__Host-` cookies can only be set by this exact address over HTTPS. */
const ATTEMPT = '__Host-login';
const ATTEMPT_SECONDS = 600;
const EMAIL_ATTEMPT = '__Host-email';

export interface SignInWays {
  google: GoogleKeys | null;
  /** The key for sending email. */
  email: string | null;
  /** Turnstile, which proves that a person asks for the code. */
  captcha: { site: string; secret: string } | null;
}

/** Each way is off until its keys are set. */
export function signInWays(env: Env): SignInWays {
  const { GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret, TURNSTILE_SITE_KEY: site, TURNSTILE_SECRET_KEY: captcha } = env;
  return { google: id && secret ? { id, secret } : null, email: env.RESEND_API_KEY || null, captcha: site && captcha ? { site, secret: captcha } : null };
}
export const canSignIn = (ways: SignInWays) => ways.google !== null || ways.email !== null;

export async function accountOf(request: Request, accounts: AccountStore): Promise<Account | null> {
  const session = readCookie(request, SESSION);
  return session ? accounts.find(session) : null;
}

/** Handles /api/me and /api/auth/*. */
export async function authRoute(request: Request, url: URL, ways: SignInWays, accounts: AccountStore, pictures: PictureStore, codes: EmailCodes, readBody: (r: Request) => Promise<Record<string, unknown> | null>): Promise<Response> {
  const { google: keys, email: mailKey } = ways;
  const open = canSignIn(ways);
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const tellAdmin = async (session: string) => {
    const admin = mailKey && (await accounts.adminEmail(session));
    if (admin) await sendSignedIn(mailKey, admin, ip);
  };
  const fromHere = request.headers.get('Origin') === url.origin;
  switch (`${request.method} ${url.pathname}`) {
    case 'GET /api/me': {
      const account = open ? await accountOf(request, accounts) : null;
      const me: Me = { signIn: open, google: keys !== null, email: mailKey !== null, captcha: (mailKey && ways.captcha?.site) ?? null, account: account && { name: account.name, avatar: account.avatar, google: account.google === 1, googleAvatar: account.googleAvatar, named: account.named === 1, admin: account.admin === 1 } };
      return Response.json(me, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'PUT /api/me': {
      if (!fromHere) return new Response(null, { status: 403 });
      const account = open ? await accountOf(request, accounts) : null;
      if (!account) return Response.json({ error: 'signInFirst' }, { status: 401 });
      try {
        const body = await readBody(request);
        await accounts.saveProfile(account.id, cleanName(body?.name), cleanAvatar(body?.avatar));
        return new Response(null, { status: 204 });
      } catch (e) {
        if (e instanceof RoomError) return Response.json({ error: e.code }, { status: 400 });
        throw e;
      }
    }
    case 'GET /api/auth/google': {
      if (!keys) break;
      const { url: google, attempt } = await start(keys, url.origin, url.searchParams.get('to') ?? '/', url.searchParams.has('face'));
      return redirect(google, cookie(ATTEMPT, encodeURIComponent(JSON.stringify(attempt)), ATTEMPT_SECONDS));
    }
    case 'GET /api/auth/google/callback': {
      if (!keys) break;
      const attempt = readAttempt(request);
      const who = await finish(keys, url, attempt);
      if (!who) return redirect(`/sign-in?failed=1${attempt ? `&to=${encodeURIComponent(attempt.to)}` : ''}`, cookie(ATTEMPT, '', 0));
      const name = [...who.name.replace(/[\p{C}\s]+/gu, ' ').trim()].slice(0, NAME_MAX).join('').trim();
      const picture = await fetchPicture(who.picture);
      const avatar = picture && (await pictures.add(picture, null));
      const { session, named } = await accounts.signInWithGoogle(who.id, who.email, name, randomCharacter(), avatar, Date.now(), attempt!.face === true);
      await tellAdmin(session);
      // Google gives a real name, so people first pick the one that others will see.
      return redirect(named ? attempt!.to : `/sign-in?name=1&to=${encodeURIComponent(attempt!.to)}`, cookie(ATTEMPT, '', 0), sessionCookie(url, session, SESSION_DAYS * 24 * 60 * 60));
    }
    case 'POST /api/auth/email': {
      if (!mailKey) break;
      if (!fromHere) return new Response(null, { status: 403 });
      const body = await readBody(request);
      const email = cleanEmail(body?.email);
      if (!email) return emailFail('badEmail');
      if (ways.captcha && !(await isHuman(ways.captcha, body?.captcha, ip))) return emailFail('notHuman');
      const made = await codes.create(email, ip);
      if (made === 'full') return emailFail('codesFull');
      if ('wait' in made) return emailFail('tooManyCodes', made.wait);
      if (!(await sendCode(mailKey, email, made.code, body?.lang === 'en' ? 'en' : 'zh'))) {
        await codes.drop(made.token);
        return emailFail('notSent');
      }
      const admins = await codes.warn();
      if (admins.length) await sendWarning(mailKey, admins);
      return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie(EMAIL_ATTEMPT, made.token, CODE_MINUTES * 60) } });
    }
    case 'POST /api/auth/email/verify': {
      if (!mailKey) break;
      if (!fromHere) return new Response(null, { status: 403 });
      const token = readCookie(request, EMAIL_ATTEMPT);
      const body = await readBody(request);
      const proved = token ? await codes.check(token, String(body?.code)) : 'codeGone';
      if (typeof proved === 'string') return emailFail(proved);
      // The name is public, so it never comes from the address.
      const { session, named } = await accounts.signInWithEmail(proved.email, `玩家${1000 + randomBelow(9000)}`, randomCharacter());
      await tellAdmin(session);
      const headers = new Headers({ 'Cache-Control': 'no-store' });
      headers.append('Set-Cookie', cookie(EMAIL_ATTEMPT, '', 0));
      headers.append('Set-Cookie', sessionCookie(url, session, SESSION_DAYS * 24 * 60 * 60));
      return Response.json({ to: safePath(String(body?.to ?? '/'), url.origin), named }, { headers });
    }
    case 'POST /api/auth/logout': {
      if (!open) break;
      if (!fromHere) return new Response(null, { status: 403 });
      const session = readCookie(request, SESSION);
      if (session) await (url.searchParams.has('everywhere') ? accounts.signOutEverywhere(session) : accounts.signOut(session));
      return new Response(null, { status: 204, headers: { 'Set-Cookie': sessionCookie(url, '', 0) } });
    }
  }
  return new Response(null, { status: 404 });
}

const randomCharacter = () => `art:${characters[randomBelow(characters.length)]}`;

const EMAIL_STATUS: Record<EmailError, number> = { badEmail: 400, tooManyCodes: 429, codesFull: 503, notHuman: 403, notSent: 502, wrongCode: 400, codeGone: 410 };
const emailFail = (error: EmailError, wait = 0) => Response.json(wait ? { error, wait } : { error }, { status: EMAIL_STATUS[error] });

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
