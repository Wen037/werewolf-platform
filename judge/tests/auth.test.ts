import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountStore, SESSION_DAYS } from '../worker/account-store.ts';
import { authRoute, type AccountsStub } from '../worker/auth.ts';

const keys = { id: 'client-id', secret: 'client-secret' };
const origin = 'https://judge.werewolf.sg';

function setup() {
  const db = new DatabaseSync(':memory:');
  const store = new AccountStore((query, ...values) => db.prepare(query).all(...values) as Record<string, unknown>[]);
  const accounts = {
    signIn: (g: string, n: string, a: string) => store.signIn(g, n, a, Date.now()),
    find: (s: string) => store.find(s, Date.now()),
    signOut: (s: string) => store.signOut(s),
  } as unknown as AccountsStub;
  const call = (method: string, path: string, cookie = '', on: typeof keys | null = keys) => {
    const url = new URL(path, origin);
    return authRoute(new Request(url, { method, headers: { Cookie: cookie } }), url, on, accounts);
  };
  return { db, store, call };
}
const cookies = (r: Response) => r.headers.getSetCookie().map((c) => c.split(';')[0]!).filter((c) => !c.endsWith('=')).join('; ');

function googleSays(claims: object, status = 200) {
  const id_token = `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x`;
  const fake = vi.fn(async (_url: string, _init: { body: URLSearchParams }) => Response.json({ id_token }, { status }));
  vi.stubGlobal('fetch', fake);
  return fake;
}
afterEach(() => vi.unstubAllGlobals());

async function signIn(call: ReturnType<typeof setup>['call'], to = '/new') {
  const out = await call('GET', `/api/auth/google?to=${encodeURIComponent(to)}`);
  const google = new URL(out.headers.get('Location')!);
  const back = await call('GET', `/api/auth/google/callback?code=abc&state=${google.searchParams.get('state')}`, cookies(out));
  return { google, out, back };
}

describe('Google sign-in', () => {
  it('signs in, remembers the person, and signs out', async () => {
    const { call } = setup();
    const token = googleSays({ aud: keys.id, sub: 'g1', name: '一二三四五六七八九十一二' });
    const { google, back } = await signIn(call);
    expect(google.origin).toBe('https://accounts.google.com');
    expect(google.searchParams.get('redirect_uri')).toBe(`${origin}/api/auth/google/callback`);
    expect(google.href).not.toContain(keys.secret);
    expect(token.mock.calls[0]![1].body.get('client_secret')).toBe(keys.secret);
    expect(back.headers.get('Location')).toBe(`${origin}/new`);
    expect(back.headers.getSetCookie().at(-1)).toMatch(/^__Secure-session=.+HttpOnly; Secure; SameSite=Lax; Domain=werewolf.sg$/);

    const session = cookies(back);
    const me = await (await call('GET', '/api/me', session)).json();
    expect(me).toEqual({ signIn: true, account: { name: '一二三四五六七八九十', avatar: expect.stringMatching(/^[\w-]{12}$/) } });
    await call('POST', '/api/auth/logout', session);
    expect(await (await call('GET', '/api/me', session)).json()).toMatchObject({ account: null });
  });

  it('refuses a callback that this browser did not start', async () => {
    const { call } = setup();
    const token = googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    for (const cookie of ['', '__Host-login=%7Bbroken', `__Host-login=${encodeURIComponent('{"state":"other","verifier":"v","to":"/"}')}`]) {
      const r = await call('GET', '/api/auth/google/callback?code=abc&state=mine', cookie);
      expect(r.headers.get('Location')).toBe('/?signIn=failed');
    }
    expect(token).not.toHaveBeenCalled();
  });

  it.each([[{ aud: 'someone-else', sub: 'g1' }, 200], [{ aud: 'client-id', sub: 'g1' }, 400]])('refuses a bad answer from Google %#', async (claims, status) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    googleSays(claims, status);
    expect((await signIn(setup().call)).back.headers.get('Location')).toBe('/?signIn=failed');
  });

  it.each(['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'http://['])('never sends people to %s', async (to) => {
    googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    expect((await signIn(setup().call, to)).back.headers.get('Location')).toBe(`${origin}/`);
  });

  it('returns to the front page', async () => {
    googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    expect((await signIn(setup().call, 'https://werewolf.sg/')).back.headers.get('Location')).toBe('https://werewolf.sg/');
  });
  it('keeps odd paths on this site', async () => {
    googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    const to = (await signIn(setup().call, '/..//evil.example')).back.headers.get('Location')!;
    expect(new URL(to, origin).origin).toBe(origin);
  });

  it('is off without keys', async () => {
    const { call } = setup();
    expect(await (await call('GET', '/api/me', '', null)).json()).toEqual({ signIn: false, account: null });
    expect((await call('GET', '/api/auth/google', '', null)).status).toBe(404);
  });
});

describe('accounts', () => {
  it('keeps one account per person, and the name they chose', async () => {
    const { store, db } = setup();
    const first = (await store.find(await store.signIn('g1', 'A', 'x', 0), 1))!;
    store.rename(first.id, '小满', 'y');
    const session = await store.signIn('g1', 'B', 'z', 2);
    expect(await store.find(session, 3)).toEqual({ id: first.id, name: '小满', avatar: 'y' });
    expect(JSON.stringify(db.prepare('SELECT * FROM sessions').all())).not.toContain(session);
  });
  it('ends a session after 90 days', async () => {
    const { store } = setup();
    const session = await store.signIn('g1', 'A', 'x', 0);
    const end = SESSION_DAYS * 24 * 60 * 60 * 1000;
    expect(await store.find(session, end - 1)).not.toBeNull();
    expect(await store.find(session, end)).toBeNull();
    expect(await store.find('nope', 1)).toBeNull();
  });
});
