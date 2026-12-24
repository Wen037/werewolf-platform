import type { Account, AccountStore } from './account-store.ts';
import { RoomError } from './errors.ts';
import { cleanName } from './room-state.ts';

/** Handles /api/players: admins look people up and change their names. */
export async function playerRoute(request: Request, url: URL, account: Account | null, accounts: AccountStore, readBody: (r: Request) => Promise<Record<string, unknown> | null>): Promise<Response> {
  if (!account?.admin) return new Response(null, { status: 403 });
  if (request.method === 'GET' && url.pathname === '/api/players') {
    const before = url.searchParams.get('before');
    const found = await accounts.players((url.searchParams.get('search') ?? '').trim().slice(0, 50), before && /^\d{1,15}$/.test(before) ? Number(before) : null);
    return Response.json(found, { headers: { 'Cache-Control': 'no-store' } });
  }
  const id = /^\/api\/players\/(\d{1,15})$/.exec(url.pathname)?.[1];
  if (request.method !== 'PUT' || !id) return new Response(null, { status: 404 });
  if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
  try {
    const name = cleanName((await readBody(request))?.name);
    return (await accounts.rename(account.id, Number(id), name)) ? Response.json({ name }) : new Response(null, { status: 404 });
  } catch (e) {
    if (e instanceof RoomError) return Response.json({ error: e.code }, { status: 400 });
    throw e;
  }
}
