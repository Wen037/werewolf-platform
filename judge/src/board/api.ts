import type { BoardError, Category, MyGame, PostList, PostPage, Sort } from '../../shared/posts.ts';
import type { Profile } from '../api.ts';

export type BoardFailure = BoardError | 'offline';
export type Answer<T> = { ok: true; value: T } | { ok: false; error: BoardFailure };

async function call<T>(method: string, path: string, body?: object): Promise<Answer<T>> {
  try {
    const res = await fetch(path, { method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    if (res.ok) return { ok: true, value: res.status === 204 ? undefined : await res.json() };
    const { error } = await res.json().catch(() => ({ error: res.status === 404 ? 'gone' : 'offline' }));
    return { ok: false, error };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

export const fetchPosts = (category: Category | null, sort: Sort, after?: number) =>
  call<PostList>('GET', `/api/posts?${new URLSearchParams({ sort, ...(category && { category }), ...(after && { after: String(after) }) })}`);
export const fetchPost = (id: string) => call<PostPage>('GET', `/api/posts/${encodeURIComponent(id)}`);
export const fetchMyGames = () => call<MyGame[]>('GET', '/api/my-games');
export const addPost = (post: { category: Category; title: string; body: string; game: string | null }) => call<{ id: number }>('POST', '/api/posts', post);
export const addComment = (post: number, body: string, replyTo: number | null) => call<{ id: number }>('POST', `/api/posts/${post}/comments`, { body, replyTo });

export type Kind = 'posts' | 'comments';
export const setLike = (kind: Kind, id: number, on: boolean) => call<object>(on ? 'PUT' : 'DELETE', `/api/${kind}/${id}/like`);
export const remove = (kind: Kind, id: number) => call<object>('DELETE', `/api/${kind}/${id}`);
export const saveMe = (profile: Profile) => call<undefined>('PUT', '/api/me', profile);
