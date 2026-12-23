import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountStore, SESSION_DAYS } from '../worker/account-store.ts';
import { authRoute } from '../worker/auth.ts';
import { database } from './database.ts';

const keys = { id: 'client-id', secret: 'client-secret' };
const origin = 'https://judge.werewolf.sg';

function setup() {
  const { sqlite, db } = database();
  const store = new AccountStore(db);
  const call = (method: string, path: string, cookie = '', on: typeof keys | null = keys, body?: object, from = origin) => {
    const url = new URL(path, origin);
    return authRoute(new Request(url, { method, headers: { Cookie: cookie, Origin: from }, body: body && JSON.stringify(body) }), url, on, store, (r) => r.json() as Promise<Record<string, unknown>>);
  };
  return { sqlite, store, call };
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

  it('changes the name and face people show, only from this site', async () => {
    const { call } = setup();
    googleSays({ aud: keys.id, sub: 'g1', name: 'Real Name' });
    const session = cookies((await signIn(call)).back);
    const change = (body: object, cookie = session, from = origin) => call('PUT', '/api/me', cookie, keys, body, from);
    const me = async () => (await (await call('GET', '/api/me', session)).json() as { account: object }).account;
    expect((await change({ name: ' 小满 ', avatar: 'abcdefghij' })).status).toBe(204);
    expect(await me()).toEqual({ name: '小满', avatar: 'abcdefghij' });
    expect((await change({ name: '', avatar: 'abcdefghij' })).status).toBe(400);
    expect((await change({ name: 'x', avatar: 'abcdefghij' }, session, 'https://evil.example')).status).toBe(403);
    expect((await change({ name: 'x', avatar: 'abcdefghij' }, '')).status).toBe(401);
    expect(await me()).toEqual({ name: '小满', avatar: 'abcdefghij' });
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
    const { store, sqlite } = setup();
    const first = (await store.find(await store.signIn('g1', 'A', 'x', 0), 1))!;
    await store.rename(first.id, '小满', 'y');
    const session = await store.signIn('g1', 'B', 'z', 2);
    expect(await store.find(session, 3)).toEqual({ id: first.id, name: '小满', avatar: 'y' });
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM sessions').all())).not.toContain(session);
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
