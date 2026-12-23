import { BODY_MAX, COMMENT_MAX, COMMENTS_PER_POST, PAGE_SIZE, TITLE_MAX, type BoardError, type Category, type Comment, type MyGame, type Played, type Post, type PostList, type PostPage, type PostSummary, type Sort } from '../shared/posts.ts';
import type { RoomState } from './room-state.ts';

const EXCERPT = 140;
const HOUR_MS = 60 * 60 * 1000;
/** The same words again within this time are one post whose answer got lost on the way, not a second one. */
const RESEND_MS = 5 * 60 * 1000;
const POSTS_PER_HOUR = 10;
const COMMENTS_PER_MINUTE = 6;
const MY_GAMES = 10;
/** Only matters when a room could not say that its game ended. */
const LOCK_MS = 12 * HOUR_MS;

export class BoardRefusal extends Error {
  code: BoardError;
  constructor(code: BoardError) {
    super(code);
    this.code = code;
  }
}

/** The people in a running game. They can read the message board but not write on it. */
export interface Lock {
  game: string;
  accounts: number[];
}
export function lockOf(s: RoomState | null): Lock | null {
  if (!s?.game || s.test || s.game.stage.kind === 'over') return null;
  const accounts = new Set(Object.values(s.members).flatMap((m) => (m.seat !== null && m.account !== undefined ? [m.account] : [])));
  return accounts.size ? { game: s.game.id, accounts: [...accounts].sort((a, b) => a - b) } : null;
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
type CommentRow = Row & { body: string; quoteId: number | null; quoteName: string | null; quoteBody: string | null };

/** The message board in the D1 database. The tables are in migrations/. `viewer` is the reader's account, or null. */
export class PostStore {
  constructor(private db: D1Database) {}

  async list(viewer: number | null, category: Category | null, sort: Sort, after: number | null, now = Date.now()): Promise<PostList> {
    const order = sort === 'top' ? 'p.like_count, p.id' : 'p.id';
    const place = sort === 'top' ? '(SELECT like_count, id FROM posts WHERE id = ?3)' : '?3';
    const { results } = await this.db
      .prepare(`SELECT ${POST_FIELDS}, substr(p.body, 1, ${EXCERPT}) || iif(length(p.body) > ${EXCERPT}, '…', '') AS body FROM posts p JOIN accounts a ON a.id = p.account_id
        WHERE p.deleted_at IS NULL AND (?2 IS NULL OR p.category = ?2) AND (?3 IS NULL OR (${order}) < ${place})
        ORDER BY ${order.replaceAll(',', ' DESC,')} DESC LIMIT ${PAGE_SIZE + 1}`)
      .bind(viewer, category, after)
      .all<PostRow>();
    const { admin, playing } = await this.standing(viewer, now);
    return { posts: results.slice(0, PAGE_SIZE).map((r) => summary(r, viewer, admin)), more: results.length > PAGE_SIZE, playing };
  }

  async find(viewer: number | null, id: number, now = Date.now()): Promise<PostPage | null> {
    const row = await this.db
      .prepare(`SELECT ${POST_FIELDS}, p.body FROM posts p JOIN accounts a ON a.id = p.account_id WHERE p.id = ?2 AND p.deleted_at IS NULL`)
      .bind(viewer, id)
      .first<PostRow>();
    if (!row) return null;
    const { results } = await this.db
      .prepare(`SELECT c.id, c.account_id AS accountId, a.name, a.avatar, c.body, c.like_count AS likes, c.created_at AS at,
        EXISTS (SELECT 1 FROM comment_likes WHERE comment_id = c.id AND account_id = ?1) AS liked,
        q.id AS quoteId, qa.name AS quoteName, iif(q.deleted_at IS NULL, q.body, NULL) AS quoteBody
        FROM comments c JOIN accounts a ON a.id = c.account_id
        LEFT JOIN comments q ON q.id = c.reply_to_id LEFT JOIN accounts qa ON qa.id = q.account_id
        WHERE c.post_id = ?2 AND c.deleted_at IS NULL ORDER BY c.like_count DESC, c.id`)
      .bind(viewer, id)
      .all<CommentRow>();
    const { admin, playing } = await this.standing(viewer, now);
    const seats = await this.seatsIn(row.game);
    return {
      post: { ...summary(row, viewer, admin), game: row.game, played: seats.get(row.accountId) ?? null },
      comments: results.map((c): Comment => ({
        ...entry(c, viewer, admin),
        body: c.body,
        op: c.accountId === row.accountId,
        played: seats.get(c.accountId) ?? null,
        quote: c.quoteId === null ? null : { name: c.quoteName!, body: c.quoteBody },
      })),
      playing,
    };
  }

  /** The finished games that someone can add to a post: their own. */
  async gamesOf(account: number): Promise<MyGame[]> {
    const { results } = await this.db
      .prepare(`SELECT id, board_id AS board, room_code AS code, ended_at AS endedAt FROM games WHERE ${TOOK_PART} ORDER BY ended_at DESC LIMIT ${MY_GAMES}`)
      .bind(account)
      .all<MyGame>();
    return results;
  }

  async addPost(account: number, category: Category, title: string, body: string, game: string | null, now = Date.now()): Promise<number> {
    await this.mayWrite(account, now);
    const sent = await this.db
      .prepare('SELECT id FROM posts WHERE account_id = ? AND created_at > ? AND category = ? AND title = ? AND body = ? AND game_id IS ? AND deleted_at IS NULL')
      .bind(account, now - RESEND_MS, category, title, body, game)
      .first<{ id: number }>();
    if (sent) return sent.id;
    await this.notTooFast('posts', account, now - HOUR_MS, POSTS_PER_HOUR);
    if (game !== null && !(await this.db.prepare(`SELECT id FROM games WHERE ${TOOK_PART} AND id = ?2`).bind(account, game).first())) throw new BoardRefusal('badRequest');
    const made = await this.db
      .prepare('INSERT INTO posts (account_id, category, title, body, game_id, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
      .bind(account, category, title, body, game, now)
      .first<{ id: number }>();
    return made!.id;
  }

  async addComment(account: number, post: number, body: string, replyTo: number | null, now = Date.now()): Promise<number> {
    await this.mayWrite(account, now);
    const sent = await this.db
      .prepare('SELECT id FROM comments WHERE account_id = ? AND created_at > ? AND post_id = ? AND reply_to_id IS ? AND body = ? AND deleted_at IS NULL')
      .bind(account, now - RESEND_MS, post, replyTo, body)
      .first<{ id: number }>();
    if (sent) {
      await this.recount(post);
      return sent.id;
    }
    await this.notTooFast('comments', account, now - 60_000, COMMENTS_PER_MINUTE);
    const found = await this.db.prepare('SELECT comment_count AS n FROM posts WHERE id = ? AND deleted_at IS NULL').bind(post).first<{ n: number }>();
    if (!found) throw new BoardRefusal('gone');
    if (found.n >= COMMENTS_PER_POST) throw new BoardRefusal('full');
    if (replyTo !== null && !(await this.db.prepare('SELECT id FROM comments WHERE id = ? AND post_id = ? AND deleted_at IS NULL').bind(replyTo, post).first())) throw new BoardRefusal('gone');
    const made = await this.db
      .prepare('INSERT INTO comments (post_id, account_id, reply_to_id, body, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id')
      .bind(post, account, replyTo, body, now)
      .first<{ id: number }>();
    await this.recount(post);
    return made!.id;
  }

  /** Liking twice, or taking back a like that is not there, changes nothing. */
  async like(kind: 'post' | 'comment', account: number, id: number, on: boolean, now = Date.now()) {
    await this.mayWrite(account, now);
    if (!(await this.db.prepare(`SELECT id FROM ${kind}s WHERE id = ? AND deleted_at IS NULL`).bind(id).first())) throw new BoardRefusal('gone');
    await this.db.batch([
      this.db.prepare(on ? `INSERT INTO ${kind}_likes (${kind}_id, account_id) VALUES (?, ?) ON CONFLICT DO NOTHING` : `DELETE FROM ${kind}_likes WHERE ${kind}_id = ? AND account_id = ?`).bind(id, account),
      this.db.prepare(`UPDATE ${kind}s SET like_count = (SELECT count(*) FROM ${kind}_likes WHERE ${kind}_id = ?1) WHERE id = ?1`).bind(id),
    ]);
  }

  /** Hides it and keeps the row, so a mistake can be undone. Allowed during a game, because it tells nobody anything. */
  async remove(kind: 'post' | 'comment', account: number, id: number, now = Date.now()) {
    const { admin } = await this.standing(account, now);
    const gone = await this.db
      .prepare(`UPDATE ${kind}s SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL AND (account_id = ? OR ?) RETURNING ${kind === 'post' ? 'id' : 'post_id'} AS post`)
      .bind(now, id, account, Number(admin))
      .first<{ post: number }>();
    if (!gone) throw new BoardRefusal('gone');
    if (kind === 'comment') await this.recount(gone.post);
  }

  /** Replaces what one room said before. */
  async setLock(before: string | null, lock: Lock | null, now = Date.now()) {
    await this.db.batch([
      this.db.prepare('DELETE FROM players_in_game WHERE game_id IN (?, ?) OR expires_at <= ?').bind(before, lock?.game ?? null, now),
      ...(lock ? [this.db.prepare('INSERT INTO players_in_game (account_id, game_id, expires_at) SELECT value, ?, ? FROM json_each(?)').bind(lock.game, now + LOCK_MS, JSON.stringify(lock.accounts))] : []),
    ]);
  }

  private async standing(account: number | null, now: number) {
    const row = account === null ? null : await this.db
      .prepare('SELECT is_admin AS admin, banned_at AS banned, EXISTS (SELECT 1 FROM players_in_game WHERE account_id = a.id AND expires_at > ?) AS playing FROM accounts a WHERE id = ?')
      .bind(now, account)
      .first<{ admin: number; banned: number | null; playing: number }>();
    return { admin: !!row?.admin, banned: (row?.banned ?? null) !== null, playing: !!row?.playing };
  }

  private async mayWrite(account: number, now: number) {
    const { banned, playing } = await this.standing(account, now);
    if (banned) throw new BoardRefusal('banned');
    if (playing) throw new BoardRefusal('playing');
  }

  /** Deleted ones count too. */
  private async notTooFast(table: 'posts' | 'comments', account: number, since: number, limit: number) {
    const row = await this.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE account_id = ? AND created_at > ?`).bind(account, since).first<{ n: number }>();
    if (row!.n >= limit) throw new BoardRefusal('tooFast');
  }

  private async recount(post: number) {
    await this.db.prepare('UPDATE posts SET comment_count = (SELECT count(*) FROM comments WHERE post_id = ?1 AND deleted_at IS NULL) WHERE id = ?1').bind(post).run();
  }

  private async seatsIn(game: string | null): Promise<Map<number, Played>> {
    if (game === null) return new Map();
    const { results } = await this.db
      .prepare(`SELECT p.account_id AS account, p.seat, (SELECT json_group_array(role_id) FROM (SELECT role_id FROM game_cards WHERE game_id = p.game_id AND seat = p.seat ORDER BY card_no)) AS roles
        FROM game_players p WHERE p.game_id = ? AND p.account_id IS NOT NULL`)
      .bind(game)
      .all<{ account: number; seat: number; roles: string }>();
    return new Map(results.map((r) => [r.account, { seat: r.seat, roles: JSON.parse(r.roles) }]));
  }
}

const POST_FIELDS = `p.id, p.account_id AS accountId, a.name, a.avatar, p.category, p.title, p.game_id AS game, p.like_count AS likes, p.comment_count AS comments, p.created_at AS at,
  EXISTS (SELECT 1 FROM post_likes WHERE post_id = p.id AND account_id = ?1) AS liked`;
const TOOK_PART = '(host_account_id = ?1 OR EXISTS (SELECT 1 FROM game_players WHERE game_id = games.id AND account_id = ?1))';

const entry = (r: Row, viewer: number | null, admin: boolean) => {
  const mine = r.accountId === viewer;
  return { id: r.id, name: r.name, avatar: r.avatar, likes: r.likes, liked: !!r.liked, at: r.at, mine, canDelete: mine || admin };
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
