import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AccountStore, PLAYERS_PAGE } from '../worker/account-store.ts';
import { playerRoute } from '../worker/players.ts';
import { database } from './database.ts';

const origin = 'https://judge.werewolf.sg';

async function setup() {
  const { sqlite, db } = database();
  const store = new AccountStore(db);
  const join = async (email: string, name: string) => {
    const { session } = await store.signInWithEmail(email, name, 'x');
    const { id } = (await store.find(session))!;
    await store.saveProfile(id, name, 'x');
    return async () => (await store.find(session))!;
  };
  const admin = await join('admin@example.com', '管理员');
  sqlite.prepare('UPDATE accounts SET is_admin = 1 WHERE id = ?').run((await admin()).id);
  const player = await join('ming@example.com', '小明');
  const call = async (who: null | (typeof admin), method: string, path: string, body?: object, from = origin) => {
    const url = new URL(path, origin);
    return playerRoute(new Request(url, { method, headers: { Origin: from }, body: body && JSON.stringify(body) }), url, who && (await who()), store, (r) => r.json() as Promise<Record<string, unknown>>);
  };
  return { sqlite, store, join, admin, player, call };
}

describe('names', () => {
  it('only an admin can change one after it is picked', async () => {
    const { sqlite, store, admin, player, call } = await setup();
    const { id } = await player();
    await store.saveProfile(id, '自己改', 'y');
    expect(await player()).toMatchObject({ name: '小明', avatar: 'y' });

    expect((await call(null, 'PUT', `/api/players/${id}`, { name: '坤哥' })).status).toBe(403);
    expect((await call(player, 'PUT', `/api/players/${id}`, { name: '坤哥' })).status).toBe(403);
    expect((await call(admin, 'PUT', `/api/players/${id}`, { name: '坤哥' }, 'https://evil.example')).status).toBe(403);
    expect((await call(admin, 'PUT', `/api/players/${id}`, { name: ' ' })).status).toBe(400);
    expect((await call(admin, 'PUT', '/api/players/99', { name: '坤哥' })).status).toBe(404);
    expect((await player()).name).toBe('小明');
    expect(await (await call(admin, 'PUT', `/api/players/${id}`, { name: ' 坤哥 ' })).json()).toEqual({ name: '坤哥' });
    expect((await player()).name).toBe('坤哥');
    expect(sqlite.prepare('SELECT admin_id, action, target_id, before FROM admin_actions').all().map((r) => ({ ...r }))).toEqual([{ admin_id: (await admin()).id, action: 'rename', target_id: id, before: '小明' }]);

    await store.saveProfile((await admin()).id, '新管理员', 'x');
    expect((await admin()).name).toBe('新管理员');
  });

  it('shows players to an admin only, without their email', async () => {
    const { admin, player, join, call } = await setup();
    expect((await call(player, 'GET', '/api/players')).status).toBe(403);
    expect((await call(null, 'GET', '/api/players')).status).toBe(403);
    const all = await (await call(admin, 'GET', '/api/players')).text();
    expect(JSON.parse(all).players.map((p: { name: string }) => p.name)).toEqual(['小明', '管理员']);
    expect(all).not.toContain('example.com');
    expect(await (await call(admin, 'GET', '/api/players?search=%25')).json()).toEqual({ players: [], more: false });

    for (let i = 0; i < PLAYERS_PAGE; i++) await join(`p${i}@example.com`, `P${i}`);
    const first = (await (await call(admin, 'GET', '/api/players')).json()) as { players: { id: number }[]; more: boolean };
    expect([first.players.length, first.more]).toEqual([PLAYERS_PAGE, true]);
    expect(await (await call(admin, 'GET', `/api/players?before=${first.players.at(-1)!.id}`)).json()).toMatchObject({ players: [{ name: '小明' }, { name: '管理员' }], more: false });
  });

  it('the migration keeps every picked name, and lets the others pick one', () => {
    const { sqlite } = database();
    const add = sqlite.prepare('INSERT INTO accounts (name, avatar, created_at) VALUES (?, ?, 0)');
    for (const name of ['小明', '玩家1234', '', '玩家12345']) add.run(name, 'x');
    sqlite.exec(readFileSync('migrations/0009_fixed_names.sql', 'utf8').split('\n').filter((l) => l.startsWith('UPDATE')).join('\n'));
    expect(sqlite.prepare('SELECT name FROM accounts WHERE named = 0 ORDER BY id').all().map((r) => r.name)).toEqual(['玩家1234', '']);
  });
});
