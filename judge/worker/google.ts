import { HOME_ORIGIN } from '../shared/site.ts';
import { cleanEmail } from './email-codes.ts';
import { pictureType, type Picture } from './picture-store.ts';
import { randomToken } from './random.ts';

export interface GoogleKeys {
  id: string;
  secret: string;
}
/** Kept in a cookie between leaving for Google and coming back. */
export interface Attempt {
  state: string;
  verifier: string;
  to: string;
}

export const CALLBACK = '/api/auth/google/callback';

export async function start(keys: GoogleKeys, origin: string, to: string): Promise<{ url: string; attempt: Attempt }> {
  const attempt = { state: randomToken(), verifier: randomToken() + randomToken(), to: safePath(to, origin) };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(attempt.verifier));
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: keys.id,
    redirect_uri: origin + CALLBACK,
    response_type: 'code',
    scope: 'openid profile email',
    state: attempt.state,
    code_challenge: base64url(new Uint8Array(digest)),
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return { url: url.href, attempt };
}

/** Returns null when the sign-in was cancelled, too old, or not started by this browser. */
export async function finish(keys: GoogleKeys, callback: URL, attempt: Attempt | null): Promise<{ id: string; name: string; email: string | null; picture: unknown } | null> {
  const code = callback.searchParams.get('code');
  if (!code || !attempt || callback.searchParams.get('state') !== attempt.state) return null;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      code_verifier: attempt.verifier,
      client_id: keys.id,
      client_secret: keys.secret,
      redirect_uri: callback.origin + CALLBACK,
    }),
  });
  if (!res.ok) {
    console.error('Google refused the sign-in', res.status, await res.text());
    return null;
  }
  // The token comes straight from Google over HTTPS, so its signature does not need checking again.
  const { id_token } = (await res.json()) as { id_token: string };
  const who = JSON.parse(new TextDecoder().decode(fromBase64url(id_token.split('.')[1]!)));
  if (who.aud !== keys.id || typeof who.sub !== 'string') return null;
  // Google only vouches for Gmail and Workspace addresses. Any other may have a new owner by now.
  const email = cleanEmail(who.email);
  const vouched = email !== null && who.email_verified === true && (email.endsWith('@gmail.com') || typeof who.hd === 'string');
  return { id: who.sub, name: typeof who.name === 'string' ? who.name : '', email: vouched ? email : null, picture: who.picture };
}

const PICTURE_BYTES = 200_000;

/** The person's Google picture. Kept here so that their friends' phones do not have to ask Google for it. */
export async function fetchPicture(address: unknown): Promise<Picture | null> {
  if (typeof address !== 'string' || !URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== 'https:' || !url.hostname.endsWith('.googleusercontent.com')) return null;
  try {
    // The end of the address says how big the picture should be.
    const res = await fetch(url.href.replace(/=s\d+(-c)?$/, '=s256-c'), { signal: AbortSignal.timeout(4000) });
    const bytes = new Uint8Array(await res.arrayBuffer());
    const type = pictureType(bytes);
    return res.ok && type && bytes.length <= PICTURE_BYTES ? { type, bytes } : null;
  } catch {
    // Signing in matters more than the picture.
    return null;
  }
}

/** Only pages of this site and the front page, so a crafted link cannot send people elsewhere after signing in. */
export function safePath(to: string, origin: string): string {
  const url = URL.canParse(to, origin) ? new URL(to, origin) : null;
  return url && [origin, HOME_ORIGIN].includes(url.origin) ? url.href : `${origin}/`;
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromBase64url = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
