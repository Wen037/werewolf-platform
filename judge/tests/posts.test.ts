import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { PAGE_SIZE, type PostList, type PostPage } from '../shared/posts.ts';
import { cleanBody, cleanComment, cleanTitle, PostStore } from '../worker/post-store.ts';
import { postRoute } from '../worker/posts.ts';
import { database } from './database.ts';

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
  it('keeps the floor and the immediate author across 500 interleaved comments', async () => {
    const { post, sqlite, page } = setup();
    const id = await post();
    const add = sqlite.prepare('INSERT INTO comments (post_id, account_id, reply_to_id, body, created_at) VALUES (?, ?, ?, ?, ?)');
    const prev = [null, null] as (number | null)[];
    for (let i = 0; i < 500; i++) {
      const n = i % 2;
      prev[n] = Number(add.run(id, i % 4 < 2 ? ana : ben, prev[n]!, String(i), i).lastInsertRowid);
    }
    const { comments } = await page(id);
    expect(comments).toHaveLength(500);
    for (const n of [0, 1]) {
      const group = comments.slice(n * 250, n * 250 + 250);
      expect(group.map((x) => x.body)).toEqual(Array.from({ length: 250 }, (_, j) => String(2 * j + n)));
      expect(group.every((x) => x.floor === n + 2)).toBe(true);
      expect(group.slice(-2).map((x) => x.to)).toEqual(['小满', '阿坤']);
    }
  });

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

  it('preserves punctuation in a reply and keeps the other floor when the author removes it', async () => {
    const { call, post, page } = setup();
    const id = await post();
    const say = async (body: string, replyTo: number | null = null) =>
      (await call(ben, 'POST', `/api/posts/${id}/comments`, { body, replyTo })).body.id as number;
    const first = await say('first');
    const other = await say('next');
    const text = "O'Neil & 小狼\n🌙 <A>";
    const reply = await say(text, first);
    expect((await page(id)).comments.map((c) => c.body)).toEqual(['first', text, 'next']);
    expect((await call(ben, 'DELETE', `/api/comments/${reply}`)).status).toBe(200);
    for (const viewer of [null, ana, ben, boss]) {
      expect((await page(id, viewer)).comments.map((c) => [c.id, c.floor])).toEqual([[first, 2], [other, 3]]);
    }
  });

  it('numbers the floors, and keeps the replies inside theirs', async () => {
    const { call, post, page, list } = setup();
    const id = await post();
    const other = await post(ana, { title: '另一个' });
    const say = async (as: number, body: string, replyTo: number | null = null) => (await call(as, 'POST', `/api/posts/${id}/comments`, { body, replyTo })).body.id as number;
    const second = await say(ben, '值');
    const third = await say(boss, '不值');
    const thanks = await say(ana, '谢谢', second);
    await say(ben, '客气', thanks);
    expect((await page(id)).comments).toMatchObject([
      { body: '值', floor: 2, top: true, to: null, op: false },
      { body: '谢谢', floor: 2, top: false, to: null, op: true },
      { body: '客气', floor: 2, top: false, to: '阿坤' },
      { body: '不值', floor: 3, top: true, to: null },
    ]);
    expect((await call(ana, 'POST', `/api/posts/${other}/comments`, { body: 'x', replyTo: second })).status).toBe(404);

    await call(ana, 'DELETE', `/api/comments/${thanks}`);
    const after = await page(id);
    expect(after.comments.map((c) => c.body)).toEqual(['值', '客气', '不值']);
    expect(after.comments[1]!.to).toBe('阿坤');
    expect(JSON.stringify(after)).not.toContain('谢谢');

    await call(ben, 'DELETE', `/api/comments/${second}`);
    await say(ben, '再说一句');
    expect((await page(id)).comments).toMatchObject([{ id: third, floor: 3 }, { body: '再说一句', floor: 4 }]);
    expect((await list()).posts.find((p) => p.id === id)!.comments).toBe(2);
  });

  it('lets the writer of a post remove what others wrote under it, and nowhere else', async () => {
    const { call, post, page } = setup();
    const [mine, his] = [await post(ana), await post(ben)];
    const under = async (id: number) => (await call(boss, 'POST', `/api/posts/${id}/comments`, { body: 'x' })).body.id as number;
    const [a, b] = [await under(mine), await under(his)];
    expect([(await page(mine, ana)).comments[0]!.canDelete, (await page(mine, ben)).comments[0]!.canDelete, (await page(his, ana)).comments[0]!.canDelete]).toEqual([true, false, false]);
    expect((await call(ben, 'DELETE', `/api/comments/${a}`)).status).toBe(404);
    expect((await call(ana, 'DELETE', `/api/comments/${b}`)).status).toBe(404);
    expect((await call(ana, 'DELETE', `/api/comments/${a}`)).status).toBe(200);
    expect([(await page(mine)).comments.length, (await page(his)).comments.length]).toEqual([0, 1]);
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

  it('keeps the limits when everything is sent at once', async () => {
    const { call, post, sqlite } = setup();
    const id = await post(ben);
    const all = (path: string, body: (i: number) => object) => Promise.all(Array.from({ length: 20 }, (_, i) => call(ana, 'POST', path, body(i))));
    const replies = await all(`/api/posts/${id}/comments`, (i) => ({ body: `${i}` }));
    expect(replies.filter((r) => r.status === 200)).toHaveLength(6);
    expect(sqlite.prepare('SELECT comment_count AS n FROM posts').get()!.n).toBe(6);
    const posts = await all('/api/posts', (i) => ({ category: 'chat', title: `${i}`, body: 'x' }));
    expect(posts.filter((r) => r.status === 200)).toHaveLength(10);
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

it('writes down what an admin deletes, but not what people delete themselves', async () => {
  const { sqlite, call, post } = setup();
  const [a, b, own] = [await post(ana, { title: '甲' }), await post(ana, { title: '乙' }), await post(boss, { title: '丙' })];
  const floor = (await call(ben, 'POST', `/api/posts/${a}/comments`, { body: '沙发' })).body.id;
  await call(boss, 'DELETE', `/api/comments/${floor}`);
  await call(ana, 'DELETE', `/api/posts/${a}`);
  await call(boss, 'DELETE', `/api/posts/${own}`);
  await call(ben, 'DELETE', `/api/posts/${b}`);
  await call(boss, 'DELETE', `/api/posts/${b}`);
  await call(boss, 'DELETE', `/api/posts/${b}`);
  expect(sqlite.prepare('SELECT admin_id, action, target_id FROM admin_actions ORDER BY id').all().map((r) => ({ ...r }))).toEqual([
    { admin_id: boss, action: 'deleteComment', target_id: floor },
    { admin_id: boss, action: 'deletePost', target_id: b },
  ]);
});
