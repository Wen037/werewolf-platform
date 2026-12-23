import type { PostSummary } from '../../shared/posts.ts';

interface Kept {
  category: string | null;
  sort: string;
  posts: PostSummary[];
  more: boolean;
  playing: boolean;
  scroll: number;
}
let kept: Kept | null = null;

/** The list as it was left, so that going back from a post returns to the same place. */
export const keepList = (list: Kept) => { kept = list; };
export const keptList = (category: string | null, sort: string) => (kept?.category === category && kept.sort === sort ? kept : null);
/** Likes and replies may have changed while the post was open. */
export function updateKept(post: PostSummary) {
  if (kept) kept = { ...kept, posts: kept.posts.map((p) => (p.id === post.id ? { ...p, likes: post.likes, liked: post.liked, comments: post.comments } : p)) };
}
