import { existsSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { avatarUrl, CHARACTERS, characters, isAvatar, PICTURE_MAX, randomFaces, randomFaceUrl, unlikeOthers } from '../shared/avatar.ts';
import { roles } from '../shared/boards.ts';
import { AccountStore } from '../worker/account-store.ts';
import { fetchPicture } from '../worker/google.ts';
import { PictureStore } from '../worker/picture-store.ts';
import { pictureRoute } from '../worker/pictures.ts';
import { database } from './database.ts';

const origin = 'https://judge.werewolf.sg';
const webp = new Uint8Array(readFileSync('public/avatars/witch.webp'));
const jpeg = (n = 0) => new Uint8Array([0xff, 0xd8, 0xff, n]);
const pic = `pic:${'a1'.repeat(16)}`;
afterEach(() => vi.unstubAllGlobals());

describe('avatar text', () => {
  it('takes characters, kept pictures and seeds', () => {
    expect(avatarUrl('art:witch')).toBe('/avatars/witch.webp');
    expect(avatarUrl(pic)).toBe(`/api/pictures/${'a1'.repeat(16)}`);
    expect(avatarUrl('abcdefghij')).toMatch(/^\/avatars\/random\/(animal|person)-\w+\.webp$/);
    for (const good of ['art:witch', pic, 'abcdefghij', 'bot-3']) expect(isAvatar(good)).toBe(true);
  });
  it.each(['https://evil.example/a.png', '//evil.example', 'art:../secret', 'art:toString', 'art:witch:x', 'pic:short', `${pic}:x`, `${pic}\n`, 'data:image/png;base64,x', '', 5, null])('refuses %j', (bad) => {
    expect(isAvatar(bad)).toBe(false);
  });
  it('has a file for every random face, and uses them all', () => {
    for (const face of randomFaces) expect(existsSync(`public/avatars/random/${face}.webp`), face).toBe(true);
    expect(new Set(Array.from({ length: 2000 }, (_, i) => randomFaceUrl(`seed${i}`))).size).toBe(randomFaces.length);
  });
  it('gives another random face only when someone has the same one', () => {
    const table: string[] = [];
    for (let i = 0; i < 40; i++) table.push(unlikeOthers(`${i}`.padStart(20, 'x'), table));
    expect(new Set(table.map(avatarUrl)).size).toBe(40);
    for (const avatar of table) expect(isAvatar(avatar)).toBe(true);
    expect(unlikeOthers('abcdefghij', ['art:witch'])).toBe('abcdefghij');
    for (const chosen of ['art:witch', pic, 'robot']) expect(unlikeOthers(chosen, [chosen])).toBe(chosen);
  });
  it('has a file and a role for every character', () => {
    for (const c of characters) {
      expect(existsSync(`public/avatars/${c}.webp`), c).toBe(true);
      expect(roles[CHARACTERS[c]], c).toBeDefined();
    }
  });
});

async function setup() {
  const { db, sqlite } = database();
  const accounts = new AccountStore(db);
  const id = (await accounts.find((await accounts.signInWithEmail('a@example.com', 'A', 'x')).session))!.id;
  const pictures = new PictureStore(db);
  const call = (method: string, path: string, body?: Uint8Array<ArrayBuffer>, account: number | null = id, from = origin) => {
    const url = new URL(path, origin);
    return pictureRoute(new Request(url, { method, headers: { Origin: from, ...(body && { 'Content-Length': String(body.length) }) }, body }), url, account, pictures);
  };
  return { id, accounts, pictures, sqlite, call };
}

describe('uploading a picture', () => {
  it('keeps it and shows it to anyone', async () => {
    const { call } = await setup();
    const { avatar } = await (await call('POST', '/api/pictures', webp)).json() as { avatar: string };
    expect(isAvatar(avatar)).toBe(true);
    const shown = await call('GET', avatarUrl(avatar)!, undefined, null);
    expect(shown.headers.get('Content-Type')).toBe('image/webp');
    expect(shown.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(new Uint8Array(await shown.arrayBuffer())).toEqual(webp);
    expect((await call('GET', avatarUrl(pic)!)).status).toBe(404);
    expect((await call('GET', '/api/pictures/x')).status).toBe(404);
  });

  it('refuses strangers, other sites, other kinds of file and big files', async () => {
    const { call } = await setup();
    const text = (s: string) => new TextEncoder().encode(s);
    expect((await call('POST', '/api/pictures', webp, null)).status).toBe(401);
    expect((await call('POST', '/api/pictures', webp, 1, 'https://evil.example')).status).toBe(403);
    for (const bad of ['<svg xmlns="http://www.w3.org/2000/svg"/>', '<html>', 'GIF89a', '']) expect((await call('POST', '/api/pictures', text(bad))).status).toBe(400);
    const big = new Uint8Array(PICTURE_MAX + 1);
    big.set(jpeg());
    expect((await call('POST', '/api/pictures', big)).status).toBe(413);
  });

  it('keeps a maximum-size picture unchanged across accounts and other uploads', async () => {
    const { call, accounts } = await setup();
    const other = (await accounts.find((await accounts.signInWithEmail('b@example.com', 'B', 'y')).session))!.id;
    const bytes = new Uint8Array(PICTURE_MAX);
    bytes.set(jpeg(42));
    const upload = async (body: Uint8Array<ArrayBuffer>, id?: number) => {
      const response = await call('POST', '/api/pictures', body, id);
      expect(response.status).toBe(200);
      return (await response.json() as { avatar: string }).avatar;
    };
    const original = await upload(bytes);
    expect(await upload(bytes, other)).toBe(original);
    expect(await upload(jpeg(43), other)).not.toBe(original);
    const stored = await call('GET', avatarUrl(original)!, undefined, null);
    expect(Buffer.from(await stored.arrayBuffer()).equals(Buffer.from(bytes))).toBe(true);
  });

  it('takes ten new pictures a day', async () => {
    const { call } = await setup();
    for (let i = 0; i < 10; i++) expect((await call('POST', '/api/pictures', jpeg(i))).status).toBe(200);
    expect((await call('POST', '/api/pictures', jpeg(10))).status).toBe(429);
  });
});

describe('the Google picture', () => {
  it('is fetched only from Google, and only when it is a picture', async () => {
    const fake = vi.fn(async (_: string) => new Response(jpeg()));
    vi.stubGlobal('fetch', fake);
    expect(await fetchPicture('https://lh3.googleusercontent.com/a/abc=s96-c')).toEqual({ type: 'image/jpeg', bytes: jpeg() });
    expect(fake.mock.calls[0]![0]).toBe('https://lh3.googleusercontent.com/a/abc=s256-c');
    for (const bad of ['http://lh3.googleusercontent.com/a', 'https://googleusercontent.com.evil.example/a', 'https://evilgoogleusercontent.com/a', 'x', undefined]) expect(await fetchPicture(bad)).toBeNull();
    expect(fake).toHaveBeenCalledTimes(1);
    vi.stubGlobal('fetch', async () => new Response('<html>'));
    expect(await fetchPicture('https://lh3.googleusercontent.com/a')).toBeNull();
    vi.stubGlobal('fetch', async () => { throw new Error('down'); });
    expect(await fetchPicture('https://lh3.googleusercontent.com/a')).toBeNull();
  });

  it('is the default, follows Google, and gives way to a choice', async () => {
    const { accounts } = await setup();
    const signIn = async (google: string | null) => (await accounts.find((await accounts.signInWithGoogle('g1', null, 'G', 'art:dog', google)).session))!;
    const first = await signIn(null);
    expect(first.avatar).toBe('art:dog');
    // An account from before Google pictures were kept.
    expect((await signIn('pic:1')).avatar).toBe('pic:1');
    expect((await signIn('pic:2')).avatar).toBe('pic:2');
    expect(await signIn(null)).toMatchObject({ avatar: 'pic:2', googleAvatar: 'pic:2' });
    await accounts.saveProfile(first.id, 'G', 'art:witch');
    expect(await signIn('pic:3')).toMatchObject({ avatar: 'art:witch', googleAvatar: 'pic:3' });
  });

  it('never replaces a saved face on a later sign-in, unless asked to', async () => {
    const { accounts } = await setup();
    const signIn = async (google: string | null, ask = false) => (await accounts.find((await accounts.signInWithGoogle('g1', null, 'G', 'art:dog', google, Date.now(), ask)).session))!;
    // Google's picture could not be fetched the first time.
    const { id } = await signIn(null);
    await accounts.saveProfile(id, 'G', 'art:witch');
    expect(await signIn('pic:1')).toMatchObject({ avatar: 'art:witch', googleAvatar: 'pic:1' });
    expect(await signIn(null, true)).toMatchObject({ avatar: 'art:witch' });
    expect(await signIn('pic:2', true)).toMatchObject({ avatar: 'pic:2' });
  });

  it('does not replace a picture uploaded before the first sign-in with Google', async () => {
    const { accounts, id } = await setup();
    await accounts.saveProfile(id, 'A', 'pic:mine');
    const { session } = await accounts.signInWithGoogle('g1', 'a@example.com', 'G', 'art:dog', 'pic:g');
    expect(await accounts.find(session)).toMatchObject({ id, avatar: 'pic:mine', googleAvatar: 'pic:g' });
  });
});
