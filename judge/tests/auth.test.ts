import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountStore, ADMIN_ACTION_DAYS, ADMIN_SESSION_DAYS, SESSION_DAYS } from '../worker/account-store.ts';
import { authRoute } from '../worker/auth.ts';
import { CODE_MINUTES, CODE_TRIES, EmailCodes, LIMITS, SITE_DAY, cleanEmail } from '../worker/email-codes.ts';
import { network } from '../worker/network.ts';
import { PictureStore } from '../worker/picture-store.ts';
import { database } from './database.ts';

const keys = { id: 'client-id', secret: 'client-secret' };
const origin = 'https://judge.werewolf.sg';

function setup() {
  const { sqlite, db } = database();
  const store = new AccountStore(db);
  const call = (method: string, path: string, cookie = '', on: typeof keys | null = keys, body?: object, from = origin, captcha: { site: string; secret: string } | null = null) => {
    const url = new URL(path, origin);
    return authRoute(new Request(url, { method, headers: { Cookie: cookie, Origin: from }, body: body && JSON.stringify(body) }), url, { google: on, email: on && 'mail-key', captcha }, store, new PictureStore(db), new EmailCodes(db), (r) => r.json() as Promise<Record<string, unknown>>);
  };
  return { sqlite, store, codes: new EmailCodes(db), call };
}
/** Where a new account ends up after picking its name. */
const goal = (r: Response) => {
  const to = new URL(r.headers.get('Location')!, origin);
  expect(to.pathname + to.search).toMatch(/^\/sign-in\?name=1&to=/);
  return to.searchParams.get('to');
};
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
    expect(goal(back)).toBe(`${origin}/new`);
    expect(back.headers.getSetCookie().at(-1)).toMatch(/^__Secure-session=.+HttpOnly; Secure; SameSite=Lax; Domain=werewolf.sg$/);

    const session = cookies(back);
    const me = await (await call('GET', '/api/me', session)).json();
    expect(me).toEqual({ signIn: true, google: true, email: true, captcha: null, account: { name: '一二三四五六七八九十', avatar: expect.stringMatching(/^art:/), google: true, googleAvatar: null, named: false, admin: false } });
    await call('POST', '/api/auth/logout', session);
    expect(await (await call('GET', '/api/me', session)).json()).toMatchObject({ account: null });
  });

  it('gives a new account its Google picture, and a saved one only when asked', async () => {
    const { call } = setup();
    const id_token = `x.${Buffer.from(JSON.stringify({ aud: keys.id, sub: 'g1', name: 'A', picture: 'https://lh3.googleusercontent.com/a/abc=s96-c' })).toString('base64url')}.x`;
    vi.stubGlobal('fetch', async (url: string) => (url.includes('googleusercontent') ? new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])) : Response.json({ id_token })));
    const enter = async (query = '') => {
      const out = await call('GET', `/api/auth/google?to=/new${query}`);
      const state = new URL(out.headers.get('Location')!).searchParams.get('state');
      const session = cookies(await call('GET', `/api/auth/google/callback?code=abc&state=${state}`, cookies(out)));
      return { session, face: ((await (await call('GET', '/api/me', session)).json()) as { account: { avatar: string } }).account.avatar };
    };
    const { session, face } = await enter();
    expect(face).toMatch(/^pic:/);
    await call('PUT', '/api/me', session, keys, { name: '小满', avatar: 'art:witch' });
    expect((await enter()).face).toBe('art:witch');
    expect((await enter('&face=1')).face).toBe(face);
  });

  it('lets people pick their name once and change their face, only from this site', async () => {
    const { call } = setup();
    googleSays({ aud: keys.id, sub: 'g1', name: 'Real Name' });
    const session = cookies((await signIn(call)).back);
    const change = (body: object, cookie = session, from = origin) => call('PUT', '/api/me', cookie, keys, body, from);
    const me = async () => (await (await call('GET', '/api/me', session)).json() as { account: object }).account;
    expect((await change({ name: ' 小满 ', avatar: 'abcdefghij' })).status).toBe(204);
    expect(await me()).toMatchObject({ name: '小满', avatar: 'abcdefghij' });
    expect((await change({ name: '改名', avatar: 'klmno' })).status).toBe(204);
    expect(await me()).toMatchObject({ name: '小满', avatar: 'klmno', named: true });
    expect((await change({ name: '', avatar: 'abcdefghij' })).status).toBe(400);
    expect((await change({ name: 'x', avatar: 'abcdefghij' }, session, 'https://evil.example')).status).toBe(403);
    expect((await change({ name: 'x', avatar: 'abcdefghij' }, '')).status).toBe(401);
    expect(await me()).toMatchObject({ name: '小满', avatar: 'klmno' });
    // Someone who has a name goes straight back.
    expect((await signIn(call)).back.headers.get('Location')).toBe(`${origin}/new`);
  });

  it('refuses a callback that this browser did not start', async () => {
    const { call } = setup();
    const token = googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    for (const cookie of ['', '__Host-login=%7Bbroken', `__Host-login=${encodeURIComponent('{"state":"other","verifier":"v","to":"/"}')}`]) {
      const r = await call('GET', '/api/auth/google/callback?code=abc&state=mine', cookie);
      expect(r.headers.get('Location')).toMatch(/^\/sign-in\?failed=1/);
    }
    expect(token).not.toHaveBeenCalled();
  });

  it.each([[{ aud: 'someone-else', sub: 'g1' }, 200], [{ aud: 'client-id', sub: 'g1' }, 400]])('refuses a bad answer from Google %#', async (claims, status) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    googleSays(claims, status);
    expect((await signIn(setup().call)).back.headers.get('Location')).toMatch(/^\/sign-in\?failed=1/);
  });

  it.each(['https://evil.example/', '//evil.example', '/\\evil.example', 'javascript:alert(1)', 'http://['])('never sends people to %s', async (to) => {
    googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    expect(goal((await signIn(setup().call, to)).back)).toBe(`${origin}/`);
  });

  it('returns to the front page', async () => {
    googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    expect(goal((await signIn(setup().call, 'https://werewolf.sg/')).back)).toBe('https://werewolf.sg/');
  });
  it('keeps odd paths on this site', async () => {
    googleSays({ aud: keys.id, sub: 'g1', name: 'A' });
    const to = goal((await signIn(setup().call, '/..//evil.example')).back)!;
    expect(new URL(to, origin).origin).toBe(origin);
  });

  it('is off without keys', async () => {
    const { call } = setup();
    expect(await (await call('GET', '/api/me', '', null)).json()).toEqual({ signIn: false, google: false, email: false, captcha: null, account: null });
    expect((await call('GET', '/api/auth/google', '', null)).status).toBe(404);
  });
});

describe('accounts', () => {
  it('keeps one account per person, and the name they chose', async () => {
    const { store, sqlite } = setup();
    const first = (await store.find((await store.signInWithGoogle('g1', null, 'A', 'x', null, 0)).session, 1))!;
    await store.saveProfile(first.id, '小满', 'y');
    const { session } = await store.signInWithGoogle('g1', null, 'B', 'z', null, 2);
    expect(await store.find(session, 3)).toMatchObject({ id: first.id, name: '小满', avatar: 'y' });
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM sessions').all())).not.toContain(session);
  });
  it('ends the session of an admin after 7 days', async () => {
    const { store, sqlite } = setup();
    await store.signInWithEmail('a@example.com', 'A', 'x', 0);
    sqlite.exec('UPDATE accounts SET is_admin = 1');
    const { session } = await store.signInWithEmail('a@example.com', 'A', 'x', 0);
    const end = ADMIN_SESSION_DAYS * 24 * 60 * 60 * 1000;
    expect(await store.find(session, end - 1)).not.toBeNull();
    expect(await store.find(session, end)).toBeNull();
  });
  it('forgets what admins did after a year', async () => {
    const { store, sqlite } = setup();
    await store.signInWithEmail('a@example.com', 'A', 'x', 0);
    sqlite.exec('UPDATE accounts SET is_admin = 1');
    await store.rename(1, 1, 'B', 0);
    await store.rename(1, 1, 'C', 1);
    await store.signInWithEmail('b@example.com', 'B', 'x', ADMIN_ACTION_DAYS * 24 * 60 * 60 * 1000);
    expect(sqlite.prepare('SELECT before FROM admin_actions').all().map((r) => r.before)).toEqual(['B']);
  });
  it('ends a session after 90 days', async () => {
    const { store } = setup();
    const { session } = await store.signInWithGoogle('g1', null, 'A', 'x', null, 0);
    const end = SESSION_DAYS * 24 * 60 * 60 * 1000;
    expect(await store.find(session, end - 1)).not.toBeNull();
    expect(await store.find(session, end)).toBeNull();
    expect(await store.find('nope', 1)).toBeNull();
  });
});

describe('email sign-in', () => {
  function resend(status = 200) {
    const fake = vi.fn(async (_url: string, _init: { headers: Record<string, string>; body: string }) => Response.json({}, { status }));
    vi.stubGlobal('fetch', fake);
    return { fake, code: () => /\d{6}/.exec(JSON.parse(fake.mock.calls.at(-1)![1].body).text)![0] };
  }
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  it('emails an admin about a new sign-in, and nobody else', async () => {
    const { call, sqlite, store } = setup();
    const mail = resend();
    const mails = () => mail.fake.mock.calls.map(([, init]) => JSON.parse(init.body) as { to: string[]; subject: string });
    const signInAs = async (email: string) => {
      const sent = await call('POST', '/api/auth/email', '', keys, { email, lang: 'zh' });
      return call('POST', '/api/auth/email/verify', cookies(sent), keys, { code: mail.code() });
    };
    await store.signInWithEmail('boss@example.com', '管理员', 'x');
    sqlite.exec('UPDATE accounts SET is_admin = 1');
    await signInAs('ming@example.com');
    expect(mails()).toHaveLength(1);
    expect((await signInAs('boss@example.com')).status).toBe(200);
    expect(mails()).toHaveLength(3);
    expect(mails()[2]).toMatchObject({ to: ['boss@example.com'], subject: '你的管理员账号有新登录' });
    expect(sqlite.prepare('SELECT action FROM admin_actions').all()).toHaveLength(1);
  });

  it('makes an account the first time, and finds it again', async () => {
    const { call, sqlite } = setup();
    const mail = resend();
    const signInAs = async (email: string) => {
      sqlite.exec('DELETE FROM email_codes');
      const sent = await call('POST', '/api/auth/email', '', keys, { email, lang: 'zh' });
      expect(sent.status).toBe(204);
      expect(sent.headers.getSetCookie()[0]).toMatch(/^__Host-email=\w{32}; .*HttpOnly; Secure; SameSite=Lax$/);
      return call('POST', '/api/auth/email/verify', cookies(sent), keys, { code: mail.code(), to: 'https://werewolf.sg/board' });
    };
    const first = await signInAs(' Ming@Example.com ');
    expect(JSON.parse(mail.fake.mock.calls[0]![1].body)).toMatchObject({ to: ['ming@example.com'], subject: `${mail.code()} 是你的登录码` });
    expect(await first.json()).toEqual({ to: 'https://werewolf.sg/board', named: false });
    const me = await (await call('GET', '/api/me', cookies(first))).text();
    expect(JSON.parse(me).account.name).toMatch(/^玩家\d{4}$/);
    expect(me).not.toContain('ming');
    expect(await (await signInAs('ming@example.com')).json()).toMatchObject({ named: false });
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM accounts').get()).toMatchObject({ n: 1 });
    expect(JSON.stringify(sqlite.prepare('SELECT * FROM email_codes').all())).not.toContain(mail.code());
  });

  it('needs the browser that asked, the right code, and works once', async () => {
    const { call } = setup();
    const mail = resend();
    const cookie = cookies(await call('POST', '/api/auth/email', '', keys, { email: 'a@example.com' }));
    const verify = (c: string, code: string, from = origin) => call('POST', '/api/auth/email/verify', c, keys, { code, to: 'https://evil.example/' }, from);
    expect((await verify('', mail.code())).status).toBe(410);
    expect((await verify(`__Host-email=${'0'.repeat(32)}`, mail.code())).status).toBe(410);
    expect((await verify(cookie, mail.code(), 'https://evil.example')).status).toBe(403);
    expect(await (await verify(cookie, wrong(mail.code()))).json()).toEqual({ error: 'wrongCode' });
    expect(await (await verify(cookie, mail.code())).json()).toMatchObject({ to: `${origin}/` });
    expect((await verify(cookie, mail.code())).status).toBe(410);
  });

  it('stops after a few wrong codes, and when the code is old', async () => {
    const { codes } = setup();
    const make = async (email: string) => {
      const made = await codes.create(email, 'ip', 0);
      if (made === 'full' || 'wait' in made) throw new Error('no code');
      return made;
    };
    const one = await make('a@example.com');
    for (let i = 1; i < CODE_TRIES; i++) expect(await codes.check(one.token, wrong(one.code), 1)).toBe('wrongCode');
    expect(await codes.check(one.token, wrong(one.code), 1)).toBe('codeGone');
    expect(await codes.check(one.token, one.code, 1)).toBe('codeGone');
    const two = await make('b@example.com');
    expect(await codes.check(two.token, two.code, CODE_MINUTES * 60_000)).toBe('codeGone');
  });

  it('limits codes for one address and from one place', async () => {
    const { codes } = setup();
    const minute = 60_000;
    const wait = async (email: string, ip: string, at: number) => {
      const made = await codes.create(email, ip, at);
      if (made === 'full') throw new Error('full');
      return 'wait' in made ? made.wait : null;
    };
    expect(await wait('a@example.com', 'ip0', 0)).toBeNull();
    // A minute between two codes for one address, also from another place.
    expect(await wait('a@example.com', 'ip0', 1)).toBe(60);
    expect(await wait('a@example.com', 'ip1', minute - 1)).toBe(1);
    expect(await wait('b@example.com', 'ip0', 1)).toBeNull();
    expect(await wait('a@example.com', 'ip0', minute)).toBeNull();
    for (let i = 2; i < LIMITS.emailHour; i++) expect(await wait('a@example.com', `ip${i}`, i * minute)).toBeNull();
    expect(await wait('a@example.com', 'ip9', 30 * minute)).toBe(0);
    expect(await wait('a@example.com', 'ip9', 62 * minute)).toBeNull();
    for (let i = 0; i < LIMITS.ipHour; i++) expect(await wait(`p${i}@example.com`, `2001:db8:1:2:${i}::1`, 63 * minute)).toBeNull();
    expect(await wait('late@example.com', '2001:db8:1:2:ff::1', 63 * minute)).toBe(0);
  });

  it('stops new addresses first when the whole site sends too many, and tells the admins once a day', async () => {
    const { codes, sqlite, store } = setup();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await store.signInWithEmail('admin@example.com', 'A', 'x');
    sqlite.exec("UPDATE accounts SET is_admin = 1");
    await store.signInWithEmail('old@example.com', 'B', 'x');
    const send = async (email: string, i: number, at = i) => {
      const made = await codes.create(email, `ip${i}`, at);
      return made === 'full' ? made : 'code' in made;
    };
    const told: string[][] = [];
    for (let i = 0; i < SITE_DAY.newcomers; i++) {
      expect(await send(`p${i}@example.com`, i)).toBe(true);
      told.push(await codes.warn(i));
    }
    expect(told.map((t, i) => (t.length ? [i + 1, t] : null)).filter(Boolean)).toEqual([[SITE_DAY.warn, ['admin@example.com']]]);
    expect(await send('late@example.com', 100)).toBe('full');
    expect(await send('old@example.com', 100)).toBe(true);
    for (let i = SITE_DAY.newcomers + 1; i < SITE_DAY.all; i++) sqlite.prepare("INSERT INTO email_codes VALUES (?, 'x', 'x', 'x', 0, 100)").run(`t${i}`);
    expect(await send('admin@example.com', 101)).toBe('full');
    expect(await send('late@example.com', 100, 2 * 24 * 60 * 60_000)).toBe(true);
  });

  it('sends no code without a pass from Turnstile, once its keys are set', async () => {
    const { call, sqlite } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const captcha = { site: 'site-key', secret: 'captcha-secret' };
    let says: object | null = { success: true, action: 'code' };
    const fake = vi.fn(async (url: string, _init: { body: string }) => {
      if (url.includes('turnstile') && !says) throw new Error('down');
      return Response.json(url.includes('turnstile') ? says : {});
    });
    vi.stubGlobal('fetch', fake);
    const ask = (pass?: unknown) => call('POST', '/api/auth/email', '', keys, { email: 'a@example.com', captcha: pass }, origin, captcha);
    expect(await (await call('GET', '/api/me', '', keys, undefined, origin, captcha)).json()).toMatchObject({ captcha: 'site-key' });
    for (const pass of [undefined, '', 5]) expect((await ask(pass)).status).toBe(403);
    expect(fake).not.toHaveBeenCalled();
    for (const said of [{ success: false, 'error-codes': ['timeout-or-duplicate'] }, { success: true, action: 'other' }, null]) {
      says = said;
      expect(await (await ask('pass')).json()).toEqual({ error: 'notHuman' });
    }
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM email_codes').get()).toMatchObject({ n: 0 });
    says = { success: true, action: 'code' };
    expect((await ask('pass')).status).toBe(204);
    expect(JSON.parse(fake.mock.calls.at(-2)![1].body)).toMatchObject({ secret: 'captcha-secret', response: 'pass' });
  });

  it('lets people try again at once when the email could not be sent', async () => {
    const { call } = setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    resend(500);
    expect((await call('POST', '/api/auth/email', '', keys, { email: 'a@example.com' })).status).toBe(502);
    resend();
    expect((await call('POST', '/api/auth/email', '', keys, { email: 'a@example.com' })).status).toBe(204);
    const soon = await call('POST', '/api/auth/email', '', keys, { email: 'A@example.com ' });
    expect(soon.status).toBe(429);
    expect(await soon.json()).toEqual({ error: 'tooManyCodes', wait: expect.toSatisfy((n: number) => n > 55 && n <= 60) });
  });

  it.each(['', 'a', 'a@b', 'a b@example.com', 'a@example.com,b@example.com', 'A <a@example.com>', 'a@example.com\nb', 5])('refuses %j as an address', (email) => {
    expect(cleanEmail(email)).toBeNull();
  });
  it('is off without its key', async () => {
    expect((await setup().call('POST', '/api/auth/email', '', null, { email: 'a@example.com' })).status).toBe(404);
  });
});

describe('one address, two ways to sign in', () => {
  const google = async (call: ReturnType<typeof setup>['call'], claims: object) => {
    googleSays({ aud: keys.id, name: 'G', ...claims });
    return cookies((await signIn(call)).back);
  };
  const idOf = async (store: AccountStore, cookie: string) => (await store.find(cookie.split('=')[1]!))!.id;

  it('is one account, whichever came first', async () => {
    const { store, call } = setup();
    const byEmail = (await store.find((await store.signInWithEmail('a@gmail.com', 'A', 'x')).session))!;
    expect(await idOf(store, await google(call, { sub: 'g1', email: 'A@gmail.com', email_verified: true }))).toBe(byEmail.id);

    const byGoogle = await idOf(store, await google(call, { sub: 'g2', email: 'b@firm.example', email_verified: true, hd: 'firm.example' }));
    const again = await store.signInWithEmail('b@firm.example', 'B', 'y');
    expect((await store.find(again.session))!.id).toBe(byGoogle);
  });

  it.each([{ email: 'a@example.com', email_verified: true }, { email: 'a@gmail.com', email_verified: false }, {}])('stays apart when Google does not vouch for it %#', async (claims) => {
    const { store, call } = setup();
    const owner = (await store.find((await store.signInWithEmail(claims.email ?? 'a@gmail.com', 'A', 'x')).session))!;
    expect(await idOf(store, await google(call, { sub: 'g1', ...claims }))).not.toBe(owner.id);
  });

  it('never moves an account to a second Google user', async () => {
    const { store, call } = setup();
    const claims = { email: 'a@firm.example', email_verified: true, hd: 'firm.example' };
    const first = await idOf(store, await google(call, { sub: 'g1', ...claims }));
    expect(await idOf(store, await google(call, { sub: 'g2', ...claims }))).not.toBe(first);
    expect(await idOf(store, await google(call, { sub: 'g1', ...claims }))).toBe(first);
  });

  it('adds the address to an account made before addresses were kept', async () => {
    const { store, call } = setup();
    const old = (await store.find((await store.signInWithGoogle('g1', null, 'A', 'x')).session))!;
    await google(call, { sub: 'g1', email: 'a@gmail.com', email_verified: true });
    expect((await store.find((await store.signInWithEmail('a@gmail.com', 'A', 'x')).session))!.id).toBe(old.id);
  });
});

describe('one network', () => {
  it('is an IPv4 address, or the first half of an IPv6 one however it is written', () => {
    expect(network('203.0.113.7')).toBe('203.0.113.7');
    expect(network('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2');
    expect(network('2001:db8:1:2::9')).toBe('2001:db8:1:2');
    for (const ip of ['2001:db8::1', '2001:db8::a:b:c:d', '2001:db8:0:0:5::']) expect(network(ip)).toBe('2001:db8:0:0');
  });
});

it('only signs out from a page of this site', async () => {
  const { store, call } = setup();
  const { session } = await store.signInWithEmail('a@example.com', '玩家1234', 'art:witch');
  const cookie = `__Secure-session=${session}`;
  expect((await call('POST', '/api/auth/logout', cookie, keys, undefined, 'https://evil.example')).status).toBe(403);
  expect(await store.find(session)).not.toBeNull();
  expect((await call('POST', '/api/auth/logout', cookie)).status).toBe(204);
  expect(await store.find(session)).toBeNull();
});

it('signs out everywhere, but only this account', async () => {
  const { store, call } = setup();
  const signIn = async (email: string) => (await store.signInWithEmail(email, '玩家1234', 'art:witch')).session;
  const [phone, laptop, other] = [await signIn('a@example.com'), await signIn('a@example.com'), await signIn('b@example.com')];
  expect((await call('POST', '/api/auth/logout?everywhere', '__Secure-session=nope')).status).toBe(204);
  expect(await store.find(phone)).not.toBeNull();
  expect((await call('POST', '/api/auth/logout?everywhere', `__Secure-session=${laptop}`)).status).toBe(204);
  expect(await Promise.all([phone, laptop, other].map(async (s) => (await store.find(s)) !== null))).toEqual([false, false, true]);
});
