import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { PAGE_SIZE, type PostList, type PostPage } from '../shared/posts.ts';
import { cleanBody, cleanComment, cleanTitle, lockOf, PostStore } from '../worker/post-store.ts';
import { postRoute } from '../worker/posts.ts';
import { addMember, newRoom } from '../worker/room-state.ts';
import { database } from './database.ts';
import { act, Table } from './table.ts';

const origin = 'https://werewolf.sg';
const GAME = '0f8fad5b-d9cb-469f-a165-70867728950e';
const [ana, ben, boss] = [1, 2, 3];

function setup() {
  const { sqlite, db } = database();
  sqlite.exec(`INSERT INTO accounts (id, google_id, name, avatar, is_admin, created_at) VALUES (1, 'g1', '阿坤', 'a1', 0, 0), (2, 'g2', '小满', 'a2', 0, 0), (3, 'g3', '管理员', 'a3', 1, 0);
    INSERT INTO games VALUES ('${GAME}', '4821', 1, 'classic', '{}', '0.14', 'wolf', 3, 0, 9);
    INSERT INTO game_players VALUES ('${GAME}', 4, 1, '阿坤', 'a1', 1, 3, 0);
    INSERT INTO game_cards VALUES ('${GAME}', 4, 1, 'wolf', 0);`);
  const store = new PostStore(db);
  const call = async (as: number | null, method: string, path: string, body?: object, from = origin) => {
    const url = new URL(path, origin);
    const r = await postRoute(new Request(url, { method, headers: { Origin: from }, body: body && JSON.stringify(body) }), url, as, store, (q) => q.json() as Promise<Record<string, unknown>>);
    return { status: r.status, body: (await r.json().catch(() => null)) as any };
  };
  const post = async (as = ana, more: object = {}) => (await call(as, 'POST', '/api/posts', { category: 'chat', title: '标题', body: '正文', ...more })).body.id as number;
  const list = async (as: number | null = null, query = '') => (await call(as, 'GET', `/api/posts${query}`)).body as PostList;
  const page = async (id: number, as: number | null = null) => (await call(as, 'GET', `/api/posts/${id}`)).body as PostPage;
  const reset = () => sqlite.exec('UPDATE posts SET created_at = 0; UPDATE comments SET created_at = 0');
  return { sqlite, store, call, post, list, page, reset };
}

describe('message board', () => {
  it('lets anyone read, and only people who signed in write', async () => {
    const { call, post, list, page } = setup();
    const id = await post();
    expect((await list()).posts).toMatchObject([{ id, name: '阿坤', title: '标题', body: '正文', comments: 0, likes: 0, mine: false, canDelete: false }]);
    expect((await page(id)).post.title).toBe('标题');
    expect(JSON.stringify([await list(), await page(id)])).not.toMatch(/account/i);
    for (const [method, path] of [['POST', '/api/posts'], ['POST', `/api/posts/${id}/comments`], ['PUT', `/api/posts/${id}/like`], ['DELETE', `/api/posts/${id}`]] as const) {
      expect((await call(null, method, path, {})).status, path).toBe(401);
      expect((await call(ana, method, path, {}, 'https://evil.example')).status, path).toBe(400);
    }
    expect((await list()).posts).toHaveLength(1);
  });

  it('refuses posts that are empty, too long or in no category', async () => {
    const { call } = setup();
    const ok = { category: 'chat', title: '标题', body: '' };
    for (const wrong of [{ title: '  ' }, { title: '字'.repeat(41) }, { body: '字'.repeat(2001) }, { category: 'other' }, { category: 'rules' }, { game: 'x' }, { body: 5 }]) {
      expect((await call(ana, 'POST', '/api/posts', { ...ok, ...wrong })).body).toEqual({ error: 'badRequest' });
    }
    expect((await call(ana, 'POST', '/api/posts', ok)).status).toBe(200);
  });

  it('sorts, filters and pages without gaps or repeats', async () => {
    const { post, list, call, reset } = setup();
    const ids: number[] = [];
    for (let i = 0; i < PAGE_SIZE + 5; i++) {
      ids.push(await post(ana, { category: i % 2 ? 'meetup' : 'chat' }));
      reset();
    }
    await call(ben, 'PUT', `/api/posts/${ids[3]}/like`);
    for (const [query, expected] of [['?sort=new', ids.toReversed()], ['?sort=top', [ids[3]!, ...ids.toReversed().filter((x) => x !== ids[3])]]] as const) {
      const first = await list(null, query);
      const second = await list(null, `${query}&after=${first.posts.at(-1)!.id}`);
      expect([first.more, second.more]).toEqual([true, false]);
      expect([...first.posts, ...second.posts].map((p) => p.id)).toEqual(expected);
    }
    expect((await list(null, '?category=meetup')).posts.every((p) => p.category === 'meetup')).toBe(true);
  });

  it('likes once per person, and takes it back', async () => {
    const { call, post, page } = setup();
    const id = await post();
    for (const as of [ana, ben, ben]) await call(as, 'PUT', `/api/posts/${id}/like`);
    expect((await page(id, ben)).post).toMatchObject({ likes: 2, liked: true });
    for (let i = 0; i < 2; i++) await call(ben, 'DELETE', `/api/posts/${id}/like`);
    expect((await page(id, ben)).post).toMatchObject({ likes: 1, liked: false });
  });

  it('answers a reply with its words, and hides them once they are deleted', async () => {
    const { call, post, page, list } = setup();
    const id = await post();
    const other = await post(ana, { title: '另一个' });
    const first = (await call(ben, 'POST', `/api/posts/${id}/comments`, { body: '值' })).body.id;
    await call(ana, 'POST', `/api/posts/${id}/comments`, { body: '谢谢', replyTo: first });
    expect((await page(id)).comments).toMatchObject([{ body: '值', op: false, quote: null }, { body: '谢谢', op: true, quote: { name: '小满', body: '值' } }]);
    expect((await call(ana, 'POST', `/api/posts/${other}/comments`, { body: 'x', replyTo: first })).status).toBe(404);
    await call(ben, 'DELETE', `/api/comments/${first}`);
    const after = await page(id);
    expect(after.comments).toMatchObject([{ body: '谢谢', quote: { name: '小满', body: null } }]);
    expect(JSON.stringify(after)).not.toContain('值');
    expect((await list()).posts.find((p) => p.id === id)!.comments).toBe(1);
  });

  it('lets people delete their own, and an admin delete anything', async () => {
    const { call, post, page, list, sqlite } = setup();
    const [a, b] = [await post(), await post(ana, { title: '另一个' })];
    expect((await call(ben, 'DELETE', `/api/posts/${a}`)).status).toBe(404);
    expect((await page(a, ben)).post.canDelete).toBe(false);
    expect((await page(a, boss)).post).toMatchObject({ mine: false, canDelete: true });
    expect((await call(ana, 'DELETE', `/api/posts/${a}`)).status).toBe(200);
    expect((await call(boss, 'DELETE', `/api/posts/${b}`)).status).toBe(200);
    expect((await list()).posts).toEqual([]);
    expect((await call(null, 'GET', `/api/posts/${a}`)).status).toBe(404);
    expect((await call(ben, 'POST', `/api/posts/${a}/comments`, { body: 'x' })).body).toEqual({ error: 'gone' });
    expect((await call(ben, 'PUT', `/api/posts/${a}/like`)).body).toEqual({ error: 'gone' });
    expect(sqlite.prepare('SELECT count(*) AS n FROM posts').get()!.n).toBe(2);
  });

  it('stops someone who is banned or too fast', async () => {
    const { call, post, sqlite } = setup();
    const id = await post(ben);
    let n = 0;
    const reply = () => call(ana, 'POST', `/api/posts/${id}/comments`, { body: `${n++}` });
    for (let i = 0; i < 6; i++) expect((await reply()).status).toBe(200);
    expect(await reply()).toEqual({ status: 429, body: { error: 'tooFast' } });
    sqlite.exec('UPDATE accounts SET banned_at = 1 WHERE id = 1');
    expect((await reply()).body).toEqual({ error: 'banned' });
  });

  it('attaches only a game the writer was in, and says who sat where', async () => {
    const { call, post, page } = setup();
    expect((await call(ana, 'GET', '/api/my-games')).body).toEqual([{ id: GAME, board: 'classic', code: '4821', endedAt: 9 }]);
    expect((await call(ben, 'GET', '/api/my-games')).body).toEqual([]);
    expect((await call(ben, 'POST', '/api/posts', { category: 'chat', title: 'x', body: '', game: GAME })).status).toBe(400);
    const id = await post(ana, { category: 'chat', game: GAME });
    await call(ben, 'POST', `/api/posts/${id}/comments`, { body: 'x' });
    expect(await page(id)).toMatchObject({ post: { game: GAME, played: { seat: 4, roles: ['wolf'] } }, comments: [{ played: null }] });
  });

  it('counts something sent again after a lost answer once', async () => {
    const { call, post, list, page } = setup();
    const id = await post();
    expect(await post()).toBe(id);
    expect(await post(ben)).not.toBe(id);
    const reply = async (body = '值') => (await call(ben, 'POST', `/api/posts/${id}/comments`, { body })).body.id;
    expect(await reply()).toBe(await reply());
    await reply('不值');
    expect((await page(id)).comments).toHaveLength(2);
    expect((await list()).posts).toHaveLength(2);
    await call(ana, 'DELETE', `/api/posts/${id}`);
    expect(await post()).not.toBe(id);
  });

  it('shows that a long post goes on', async () => {
    const { post, list } = setup();
    await post(ana, { body: '字'.repeat(141) });
    await post(ben, { body: '字'.repeat(140) });
    expect((await list()).posts.map((p) => p.body)).toEqual(['字'.repeat(140), `${'字'.repeat(140)}…`]);
  });

  it('is read-only for the people in a running game', async () => {
    const { store, call, post, list, page } = setup();
    const id = await post(ben);
    await store.setLock(null, { game: 'g', accounts: [ana] });
    expect([(await list(ana)).playing, (await page(id, ana)).playing, (await list(ben)).playing, (await list()).playing]).toEqual([true, true, false, false]);
    for (const [method, path] of [['POST', '/api/posts'], ['POST', `/api/posts/${id}/comments`], ['PUT', `/api/posts/${id}/like`]] as const) {
      expect((await call(ana, method, path, { category: 'chat', title: 'x', body: 'x' })).body).toEqual({ error: 'playing' });
    }
    await store.setLock('g', { game: 'g2', accounts: [ben] });
    expect([(await list(ana)).playing, (await list(ben)).playing]).toEqual([false, true]);
    await store.setLock('g2', null);
    expect((await list(ben)).playing).toBe(false);
    await store.setLock(null, { game: 'g', accounts: [ana] }, 0);
    expect((await list(ana)).playing).toBe(false);
  });
});

describe('who is in a running game', () => {
  it('locks everyone seated with an account, from the cards until the end', () => {
    let s = newRoom('4821', '375', 'classic', 't1', '房主', 'a1', 7);
    for (let n = 2; n <= 12; n++) s = addMember(s, `t${n}`, 'player', `玩家${n}`, `a${n}`, n === 3 ? 5 : undefined);
    s = addMember(s, 'late', 'player', '旁观', 'a13', 9);
    for (let n = 1; n <= 12; n++) s = act(s, `t${n}`, { type: 'sit', seat: n });
    expect(lockOf(s)).toBeNull();
    const table = new Table(act(s, 't1', { type: 'start' }));
    expect(lockOf(table.s)).toMatchObject({ accounts: [5, 7] });
    expect(lockOf({ ...table.s, test: { taken: [] } })).toBeNull();
    expect(lockOf({ ...table.s, game: { ...table.s.game!, stage: { kind: 'over' } as never } })).toBeNull();
    expect(lockOf(null)).toBeNull();
  });
});

describe('cleaning text', () => {
  it('keeps line breaks and emoji, and drops what garbles a page', () => {
    expect(cleanBody(' 一\r\n二\n\n\n\n三\u0000\u202e👨‍👩‍👧 ')).toBe('一\n二\n\n三👨‍👩‍👧');
    expect(cleanTitle(' 一\n 二 ')).toBe('一 二');
    expect(cleanTitle('👨‍👩‍👧一家')).toBe('👨‍👩‍👧一家');
    for (const blank of ['\u3164', '\u200b', '\u2800 \u200d']) expect([cleanTitle(blank), cleanComment(blank), cleanBody(blank)]).toEqual([null, null, '']);
    expect(cleanComment(' \n ')).toBeNull();
    expect(cleanComment('👍'.repeat(500))).not.toBeNull();
    expect(cleanComment('字'.repeat(501))).toBeNull();
  });
});

describe('categories', () => {
  it('gain bug reports without touching old posts, replies or likes', () => {
    const sqlite = new DatabaseSync(':memory:');
    const run = (from: string, to: string) => {
      for (const file of readdirSync('migrations').sort()) if (file >= from && file < to) sqlite.exec(readFileSync(`migrations/${file}`, 'utf8'));
    };
    run('0001', '0007');
    sqlite.exec(`
      INSERT INTO accounts (id, name, avatar, created_at) VALUES (1, 'A', 'x', 0);
      INSERT INTO posts (id, account_id, category, title, body, like_count, created_at, deleted_at) VALUES (1, 1, 'rules', 'T', 'B', 1, 5, NULL), (2, 1, 'chat', 'U', '', 0, 6, 7);
      INSERT INTO comments (id, post_id, account_id, body, created_at) VALUES (1, 1, 1, 'C', 6);
      INSERT INTO post_likes VALUES (1, 1);`);
    const all = () => ['posts', 'comments', 'post_likes'].map((t) => sqlite.prepare(`SELECT * FROM ${t}`).all().map((row) => ({ ...row })));
    const before = all();
    run('0007', '0008');
    expect(all()).toEqual(before);
    expect(sqlite.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('moves posts out of the categories that are gone', () => {
    const { sqlite } = setup();
    const add = sqlite.prepare("INSERT INTO posts (account_id, category, title, body, created_at) VALUES (1, ?, ?, '', 0)");
    const all = ['review', 'rules', 'meetup', 'board', 'chat', 'bug'];
    for (const c of all) add.run(c, c);
    sqlite.exec(readFileSync('migrations/0008_three_categories.sql', 'utf8'));
    expect(sqlite.prepare('SELECT category FROM posts ORDER BY id').all().map((p) => p.category)).toEqual(['chat', 'chat', 'meetup', 'chat', 'chat', 'bug']);
  });

  it('can be posted to and filtered by', async () => {
    const { post, list } = setup();
    const id = await post(ana, { category: 'bug' });
    await post();
    expect((await list(null, '?category=bug')).posts.map((p) => p.id)).toEqual([id]);
  });
});
