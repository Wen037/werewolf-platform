import { BODY_MAX, COMMENT_MAX, COMMENTS_PER_POST, PAGE_SIZE, TITLE_MAX, type BoardError, type Category, type Comment, type MyGame, type Played, type Post, type PostList, type PostPage, type PostSummary, type Sort } from '../shared/posts.ts';
import { renamed } from './renamed.ts';

const EXCERPT = 140;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
/** The same words again within this time are one post whose answer got lost on the way, not a second one. */
const RESEND_MS = 5 * 60 * 1000;
const POSTS_PER_HOUR = 10;
const COMMENTS_PER_MINUTE = 6;
const MY_GAMES = 10;

export class BoardRefusal extends Error {
  code: BoardError;
  constructor(code: BoardError) {
    super(code);
    this.code = code;
  }
}

interface Row {
  id: number;
  accountId: number;
  name: string;
  avatar: string;
  likes: number;
  liked: number;
  at: number;
}
type PostRow = Row & Pick<Post, 'category' | 'title' | 'body' | 'comments' | 'game'>;
/** `body` is null once it is deleted. */
type CommentRow = Row & { body: string | null; answers: number | null };

/** Deleted ones count too. Part of the statement that adds the row, so sending many at once does not get past the limit. */
const FEWER = (table: 'posts' | 'comments') => `(SELECT count(*) FROM ${table} WHERE account_id = ? AND created_at > ?) < ?`;

/** The message board in the D1 database. The tables are in migrations/. `viewer` is the reader's account, or null. */
export class PostStore {
  constructor(private db: D1Database) {}

  async list(viewer: number | null, category: Category | null, sort: Sort, after: number | null): Promise<PostList> {
    const order = sort === 'top' ? 'p.like_count, p.id' : 'p.id';
    const place = sort === 'top' ? '(SELECT like_count, id FROM posts WHERE id = ?3)' : '?3';
    const { results } = await this.db
      .prepare(`SELECT ${POST_FIELDS}, substr(p.body, 1, ${EXCERPT}) || iif(length(p.body) > ${EXCERPT}, '…', '') AS body FROM posts p JOIN accounts a ON a.id = p.account_id
        WHERE p.deleted_at IS NULL AND (?2 IS NULL OR p.category = ?2) AND (?3 IS NULL OR (${order}) < ${place})
        ORDER BY ${order.replaceAll(',', ' DESC,')} DESC LIMIT ${PAGE_SIZE + 1}`)
      .bind(viewer, category, after)
      .all<PostRow>();
    const { admin } = await this.standing(viewer);
    return { posts: results.slice(0, PAGE_SIZE).map((r) => summary(r, viewer, admin)), more: results.length > PAGE_SIZE };
  }

  async find(viewer: number | null, id: number): Promise<PostPage | null> {
    const row = await this.db
      .prepare(`SELECT ${POST_FIELDS}, p.body FROM posts p JOIN accounts a ON a.id = p.account_id WHERE p.id = ?2 AND p.deleted_at IS NULL`)
      .bind(viewer, id)
      .first<PostRow>();
    if (!row) return null;
    const { results } = await this.db
      .prepare(`SELECT c.id, c.account_id AS accountId, a.name, a.avatar, iif(c.deleted_at IS NULL, c.body, NULL) AS body, c.like_count AS likes, c.created_at AS at,
        EXISTS (SELECT 1 FROM comment_likes WHERE comment_id = c.id AND account_id = ?1) AS liked, c.reply_to_id AS answers
        FROM comments c JOIN accounts a ON a.id = c.account_id WHERE c.post_id = ?2 ORDER BY c.id`)
      .bind(viewer, id)
      .all<CommentRow>();
    const { admin } = await this.standing(viewer);
    const seats = await this.seatsIn(row.game);
    const keeper = admin || row.accountId === viewer;
    const authors = new Map(results.map((c) => [c.id, c.name]));
    return {
      post: { ...summary(row, viewer, admin), game: row.game, played: seats.get(row.accountId) ?? null },
      comments: floorsOf(results).flatMap(({ floor, rows }) => rows.map((c): Comment => ({
        ...entry(c, viewer, keeper),
        body: c.body!,
        op: c.accountId === row.accountId,
        played: seats.get(c.accountId) ?? null,
        floor,
        top: c.answers === null,
        to: c.answers === null || c.answers === rows[0]!.id ? null : authors.get(c.answers) ?? null,
      }))),
    };
  }

  /** The finished games that someone can add to a post: their own. */
  async gamesOf(account: number): Promise<MyGame[]> {
    const { results } = await this.db
      .prepare(`SELECT id, board_id AS board, room_code AS code, ended_at AS endedAt FROM games WHERE ${TOOK_PART} ORDER BY ended_at DESC LIMIT ${MY_GAMES}`)
      .bind(account)
      .all<MyGame>();
    return renamed(results);
  }

  async addPost(account: number, category: Category, title: string, body: string, game: string | null, now = Date.now()): Promise<number> {
    await this.mayWrite(account);
    const sent = await this.db
      .prepare('SELECT id FROM posts WHERE account_id = ? AND created_at > ? AND category = ? AND title = ? AND body = ? AND game_id IS ? AND deleted_at IS NULL')
      .bind(account, now - RESEND_MS, category, title, body, game)
      .first<{ id: number }>();
    if (sent) return sent.id;
    if (game !== null && !(await this.db.prepare(`SELECT id FROM games WHERE ${TOOK_PART} AND id = ?2`).bind(account, game).first())) throw new BoardRefusal('badRequest');
    const made = await this.db
      .prepare(`INSERT INTO posts (account_id, category, title, body, game_id, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE ${FEWER('posts')} RETURNING id`)
      .bind(account, category, title, body, game, now, account, now - HOUR_MS, POSTS_PER_HOUR)
      .first<{ id: number }>();
    if (!made) throw new BoardRefusal('tooFast');
    return made.id;
  }

  async addComment(account: number, post: number, body: string, replyTo: number | null, now = Date.now()): Promise<number> {
    await this.mayWrite(account);
    const sent = await this.db
      .prepare('SELECT id FROM comments WHERE account_id = ? AND created_at > ? AND post_id = ? AND reply_to_id IS ? AND body = ? AND deleted_at IS NULL')
      .bind(account, now - RESEND_MS, post, replyTo, body)
      .first<{ id: number }>();
    if (sent) {
      await this.recount(post);
      return sent.id;
    }
    const found = await this.db.prepare('SELECT comment_count AS n FROM posts WHERE id = ? AND deleted_at IS NULL').bind(post).first<{ n: number }>();
    if (!found) throw new BoardRefusal('gone');
    if (found.n >= COMMENTS_PER_POST) throw new BoardRefusal('full');
    if (replyTo !== null && !(await this.db.prepare('SELECT id FROM comments WHERE id = ? AND post_id = ? AND deleted_at IS NULL').bind(replyTo, post).first())) throw new BoardRefusal('gone');
    const made = await this.db
      .prepare(`INSERT INTO comments (post_id, account_id, reply_to_id, body, created_at) SELECT ?, ?, ?, ?, ? WHERE ${FEWER('comments')} RETURNING id`)
      .bind(post, account, replyTo, body, now, account, now - MINUTE_MS, COMMENTS_PER_MINUTE)
      .first<{ id: number }>();
    if (!made) throw new BoardRefusal('tooFast');
    await this.recount(post);
    return made.id;
  }

  /** Liking twice, or taking back a like that is not there, changes nothing. */
  async like(kind: 'post' | 'comment', account: number, id: number, on: boolean) {
    await this.mayWrite(account);
    if (!(await this.db.prepare(`SELECT id FROM ${kind}s WHERE id = ? AND deleted_at IS NULL`).bind(id).first())) throw new BoardRefusal('gone');
    await this.db.batch([
      this.db.prepare(on ? `INSERT INTO ${kind}_likes (${kind}_id, account_id) VALUES (?, ?) ON CONFLICT DO NOTHING` : `DELETE FROM ${kind}_likes WHERE ${kind}_id = ? AND account_id = ?`).bind(id, account),
      this.db.prepare(`UPDATE ${kind}s SET like_count = (SELECT count(*) FROM ${kind}_likes WHERE ${kind}_id = ?1) WHERE id = ?1`).bind(id),
    ]);
  }

  /**
   * Hides it and keeps the row, so a mistake can be undone. The writer of a post can also remove what others
   * wrote under it. A floor goes together with the replies inside it, which then have the same `deleted_at`.
   * When an admin removes what someone else wrote, `admin_actions` keeps who did it.
   */
  async remove(kind: 'post' | 'comment', account: number, id: number, now = Date.now()) {
    const { admin } = await this.standing(account);
    if (kind === 'post') {
      const found = await this.db.prepare('SELECT id FROM posts WHERE id = ?1 AND deleted_at IS NULL AND (account_id = ?2 OR ?3)').bind(id, account, Number(admin)).first();
      if (!found) throw new BoardRefusal('gone');
      await this.db.batch([
        ...(admin ? [this.record('deletePost', account, id, now)] : []),
        this.db.prepare('UPDATE posts SET deleted_at = ?1 WHERE id = ?2 AND deleted_at IS NULL').bind(now, id),
      ]);
      return;
    }
    const found = await this.db
      .prepare(`SELECT post_id AS post, reply_to_id AS answers FROM comments WHERE id = ?1 AND deleted_at IS NULL
        AND (account_id = ?2 OR ?3 OR EXISTS (SELECT 1 FROM posts WHERE id = post_id AND account_id = ?2))`)
      .bind(id, account, Number(admin))
      .first<{ post: number; answers: number | null }>();
    if (!found) throw new BoardRefusal('gone');
    const hide = this.db
      .prepare(found.answers === null
        ? `WITH RECURSIVE inside(id) AS (SELECT ?2 UNION SELECT c.id FROM comments c JOIN inside i ON c.reply_to_id = i.id)
          UPDATE comments SET deleted_at = ?1 WHERE id IN (SELECT id FROM inside) AND deleted_at IS NULL`
        : 'UPDATE comments SET deleted_at = ?1 WHERE id = ?2 AND deleted_at IS NULL')
      .bind(now, id);
    await this.db.batch([...(admin ? [this.record('deleteComment', account, id, now)] : []), hide]);
    await this.recount(found.post);
  }

  /** Goes before the change itself, in the same batch, so neither happens alone. */
  private record(action: 'deletePost' | 'deleteComment', admin: number, id: number, now: number) {
    return this.db
      .prepare(`INSERT INTO admin_actions (admin_id, action, target_id, at) SELECT ?1, ?2, id, ?3 FROM ${action === 'deletePost' ? 'posts' : 'comments'} WHERE id = ?4 AND account_id <> ?1 AND deleted_at IS NULL`)
      .bind(admin, action, now, id);
  }

  private async standing(account: number | null) {
    const row = account === null ? null : await this.db
      .prepare('SELECT is_admin AS admin, banned_at AS banned FROM accounts WHERE id = ?')
      .bind(account)
      .first<{ admin: number; banned: number | null }>();
    return { admin: !!row?.admin, banned: (row?.banned ?? null) !== null };
  }

  private async mayWrite(account: number) {
    const { banned } = await this.standing(account);
    if (banned) throw new BoardRefusal('banned');
  }

  private async recount(post: number) {
    await this.db.prepare('UPDATE posts SET comment_count = (SELECT count(*) FROM comments WHERE post_id = ?1 AND deleted_at IS NULL) WHERE id = ?1').bind(post).run();
  }

  private async seatsIn(game: string | null): Promise<Map<number, Played>> {
    if (game === null) return new Map();
    const { results } = await this.db
      .prepare(`SELECT p.account_id AS account, p.seat, (SELECT json_group_array(role_id) FROM (SELECT role_id FROM game_cards WHERE game_id = p.game_id AND seat = p.seat ORDER BY card_no)) AS roles, g.board_id AS board
        FROM game_players p JOIN games g ON g.id = p.game_id WHERE p.game_id = ? AND p.account_id IS NOT NULL`)
      .bind(game)
      .all<{ account: number; seat: number; roles: string; board: string }>();
    return new Map(results.map((r) => [r.account, { seat: r.seat, roles: renamed(JSON.parse(r.roles)), board: r.board }]));
  }
}

const POST_FIELDS = `p.id, p.account_id AS accountId, a.name, a.avatar, p.category, p.title, p.game_id AS game, p.like_count AS likes, p.comment_count AS comments, p.created_at AS at,
  EXISTS (SELECT 1 FROM post_likes WHERE post_id = p.id AND account_id = ?1) AS liked`;
const TOOK_PART = '(host_account_id = ?1 OR EXISTS (SELECT 1 FROM game_players WHERE game_id = games.id AND account_id = ?1))';

/** Puts every reply under the floor it was written in, and numbers the floors from 2. Expects the oldest first, with the deleted ones. */
function floorsOf(all: CommentRow[]) {
  const floors: { floor: number; rows: CommentRow[] }[] = [];
  const floorOf = new Map<number, (typeof floors)[number]>();
  for (const c of all) {
    let floor = c.answers === null ? undefined : floorOf.get(c.answers);
    if (!floor) floors.push(floor = { floor: floors.length + 2, rows: [] });
    floorOf.set(c.id, floor);
    if (c.body !== null) floor.rows.push(c);
  }
  return floors.filter(({ rows }) => rows[0]?.answers === null);
}

/** `keeper` may remove what others wrote. */
const entry = (r: Row, viewer: number | null, keeper: boolean) => {
  const mine = r.accountId === viewer;
  return { id: r.id, name: r.name, avatar: r.avatar, likes: r.likes, liked: !!r.liked, at: r.at, mine, canDelete: mine || keeper };
};
const summary = (r: PostRow, viewer: number | null, admin: boolean): PostSummary => ({ ...entry(r, viewer, admin), category: r.category, title: r.title, body: r.body, comments: r.comments });

/** Halves of characters, and marks that turn the writing direction around, which could garble the rest of the page. */
const GARBLES = /\p{Cs}|[\u202a-\u202e\u2066-\u2069]/gu;
/** Nothing anyone can see, including the letters that are drawn as empty space. */
const BLANK = /^[\p{C}\s\u115f\u1160\u2800\u3164\uffa0]*$/u;

/** Null when there is nothing to show, or too much. */
export function cleanTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const title = raw.replace(/[\p{Cc}\s]+/gu, ' ').replace(GARBLES, '').trim();
  return !BLANK.test(title) && [...title].length <= TITLE_MAX ? title : null;
}
export const cleanBody = (raw: unknown) => cleanText(raw, BODY_MAX);
export function cleanComment(raw: unknown): string | null {
  return cleanText(raw, COMMENT_MAX) || null;
}
function cleanText(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '').replace(GARBLES, '').replace(/\n{3,}/g, '\n\n').trim();
  if (BLANK.test(text)) return '';
  return [...text].length <= max ? text : null;
}
