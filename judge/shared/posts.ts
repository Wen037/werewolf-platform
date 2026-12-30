/** The message board, as the browser sees it. It never holds account numbers. */
export const CATEGORIES = ['meetup', 'chat', 'bug'] as const;
export type Category = (typeof CATEGORIES)[number];
export type Sort = 'new' | 'top';

export const TITLE_MAX = 40;
export const BODY_MAX = 2000;
export const COMMENT_MAX = 500;
/** All replies to a post are sent together, so there is a limit. */
export const COMMENTS_PER_POST = 500;
export const PAGE_SIZE = 20;

export type BoardError = 'badRequest' | 'signInFirst' | 'banned' | 'tooFast' | 'full' | 'gone';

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
  /** Some boards call a role by another name. */
  board: string;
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
  /** The post itself is floor 1. A reply inside a floor has that floor's number. Numbers of deleted floors are not used again. */
  floor: number;
  /** False for a reply inside a floor. */
  top: boolean;
  /** Whom a reply inside a floor answers, unless it answers the floor itself. */
  to: string | null;
}
export interface PostList {
  posts: PostSummary[];
  more: boolean;
}
export interface PostPage {
  post: Post;
  /** Each floor, followed by the replies inside it. */
  comments: Comment[];
}
export interface MyGame {
  id: string;
  board: string;
  code: string;
  endedAt: number;
}
