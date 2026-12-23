/** The message board, as the browser sees it. It never holds account numbers. */
export const CATEGORIES = ['review', 'rules', 'meetup', 'board', 'chat', 'bug'] as const;
export type Category = (typeof CATEGORIES)[number];
export type Sort = 'new' | 'top';

export const TITLE_MAX = 40;
export const BODY_MAX = 2000;
export const COMMENT_MAX = 500;
/** All replies to a post are sent together, so there is a limit. */
export const COMMENTS_PER_POST = 500;
export const PAGE_SIZE = 20;

export type BoardError = 'badRequest' | 'signInFirst' | 'playing' | 'banned' | 'tooFast' | 'full' | 'gone';

export interface Author {
  name: string;
  avatar: string;
}
interface Entry extends Author {
  id: number;
  likes: number;
  liked: boolean;
  at: number;
  mine: boolean;
  canDelete: boolean;
}
export interface PostSummary extends Entry {
  category: Category;
  title: string;
  /** Only the beginning in the list. */
  body: string;
  comments: number;
}
/** Where the writer sat in the game that the post is about. */
export interface Played {
  seat: number;
  roles: string[];
}
export interface Post extends PostSummary {
  /** The id of the finished game it is about. */
  game: string | null;
  played: Played | null;
}
export interface Comment extends Entry {
  body: string;
  /** Wrote the post. */
  op: boolean;
  played: Played | null;
  /** The reply it answers. `body` is null once that one is deleted. */
  quote: { name: string; body: string | null } | null;
}
/** `playing` means that the reader's own game is still going on, so they can read but not write. */
export interface PostList {
  posts: PostSummary[];
  more: boolean;
  playing: boolean;
}
export interface PostPage {
  post: Post;
  comments: Comment[];
  playing: boolean;
}
export interface MyGame {
  id: string;
  board: string;
  code: string;
  endedAt: number;
}
