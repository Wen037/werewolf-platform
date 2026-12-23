import { PICTURE_ID, PICTURE_MAX, type PictureError } from '../shared/avatar.ts';
import { pictureType, type PictureStore } from './picture-store.ts';

/** Handles /api/pictures. `account` is null for someone who is not signed in. */
export async function pictureRoute(request: Request, url: URL, account: number | null, pictures: PictureStore): Promise<Response> {
  const id = url.pathname.slice('/api/pictures/'.length);
  if (request.method === 'GET') {
    const picture = PICTURE_ID.test(id) ? await pictures.find(id) : null;
    if (!picture) return new Response(null, { status: 404 });
    return new Response(picture.bytes, {
      headers: { 'Content-Type': picture.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" },
    });
  }
  if (request.method !== 'POST' || id) return new Response(null, { status: 404 });
  if (request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
  if (account === null) return fail('signInFirst', 401);
  if (Number(request.headers.get('Content-Length') ?? Infinity) > PICTURE_MAX) return fail('badPicture', 413);
  const bytes = new Uint8Array(await request.arrayBuffer());
  const type = pictureType(bytes);
  if (!type || bytes.length > PICTURE_MAX) return fail('badPicture', 400);
  if (!(await pictures.mayAdd(account))) return fail('tooManyPictures', 429);
  return Response.json({ avatar: await pictures.add({ type, bytes }, account) });
}

const fail = (error: PictureError, status: number) => Response.json({ error }, { status });
