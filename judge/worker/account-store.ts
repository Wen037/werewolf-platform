import type { Player } from '../shared/protocol.ts';
import { sha256 } from './hash.ts';
import { randomToken } from './random.ts';

export const SESSION_DAYS = 90;
/** An admin can do more harm, so a stolen sign-in ends sooner. */
export const ADMIN_SESSION_DAYS = 7;
/** Older records of admin actions go. By age and not by number, or a thief could push out the traces with many small changes. */
export const ADMIN_ACTION_DAYS = 365;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Account {
  id: number;
  name: string;
  avatar: string;
  /** 1 when this account can sign in with Google. */
  google: number;
  googleAvatar: string | null;
  /** 1 once the person has picked a name. From then on only an admin can change it. */
  named: number;
  admin: number;
}

/** How many people the admin page loads at a time. */
export const PLAYERS_PAGE = 50;

/** Accounts and sign-ins in the D1 database. The tables are in migrations/. */
export class AccountStore {
  constructor(private db: D1Database) {}

  /**
   * Returns a new session. The name and avatar are only used the first time someone signs in.
   * `googleAvatar` is the face of a new account, and follows the Google picture until the person picks something else.
   * Someone who has saved a profile keeps the face they have, unless `useGoogleAvatar` says they asked for the Google one.
   * `email` is null unless Google vouches for it. It then joins the account already made with that address.
   */
  async signInWithGoogle(googleId: string, email: string | null, name: string, avatar: string, googleAvatar: string | null = null, now = Date.now(), useGoogleAvatar = false): Promise<{ session: string; named: boolean }> {
    const session = randomToken();
    await this.db.batch([
      this.db.prepare('UPDATE accounts SET google_id = ? WHERE email = ? AND google_id IS NULL AND NOT EXISTS (SELECT 1 FROM accounts WHERE google_id = ?)').bind(googleId, email, googleId),
      this.db.prepare('INSERT INTO accounts (google_id, name, avatar, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (google_id) DO NOTHING').bind(googleId, name, avatar, now),
      this.db.prepare('UPDATE accounts SET email = ? WHERE google_id = ? AND email IS NULL AND NOT EXISTS (SELECT 1 FROM accounts WHERE email = ?)').bind(email, googleId, email),
      this.db
        .prepare(`UPDATE accounts SET google_avatar = ?1,
          avatar = CASE WHEN avatar = google_avatar OR named = 0 OR ?3 THEN ?1 ELSE avatar END
          WHERE google_id = ?2 AND ?1 IS NOT NULL`)
        .bind(googleAvatar, googleId, useGoogleAvatar ? 1 : 0),
      ...(await this.newSession(session, 'google_id', googleId, now)),
    ]);
    return { session, named: await this.isNamed('google_id', googleId) };
  }

  /** Only call this once the person has proved that the address is theirs. */
  async signInWithEmail(email: string, name: string, avatar: string, now = Date.now()): Promise<{ session: string; named: boolean }> {
    const session = randomToken();
    await this.db.batch([
      this.db.prepare('INSERT INTO accounts (email, name, avatar, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING').bind(email, name, avatar, now),
      ...(await this.newSession(session, 'email', email, now)),
    ]);
    return { session, named: await this.isNamed('email', email) };
  }

  private async isNamed(column: 'google_id' | 'email', value: string): Promise<boolean> {
    return !!(await this.db.prepare(`SELECT named FROM accounts WHERE ${column} = ?`).bind(value).first<{ named: number }>())?.named;
  }

  /** Only the hash is stored, so a leaked database cannot be used to sign in. */
  private async newSession(session: string, column: 'google_id' | 'email', value: string, now: number) {
    return [
      this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
      this.db.prepare(`INSERT INTO sessions (hash, account_id, expires_at) SELECT ?, id, iif(is_admin = 1, ?, ?) FROM accounts WHERE ${column} = ?`).bind(await sha256(session), now + ADMIN_SESSION_DAYS * DAY_MS, now + SESSION_DAYS * DAY_MS, value),
      this.db.prepare('DELETE FROM admin_actions WHERE at <= ?').bind(now - ADMIN_ACTION_DAYS * DAY_MS),
      this.db.prepare(`INSERT INTO admin_actions (admin_id, action, target_id, at) SELECT id, 'signIn', id, ? FROM accounts WHERE ${column} = ? AND is_admin = 1`).bind(now, value),
    ];
  }

  async find(session: string, now = Date.now()): Promise<Account | null> {
    return this.db
      .prepare('SELECT a.id, a.name, a.avatar, a.google_id IS NOT NULL AS google, a.google_avatar AS googleAvatar, a.named, a.is_admin AS admin FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ? AND s.expires_at > ?')
      .bind(await sha256(session), now)
      .first<Account>();
  }

  /** What people change about themselves. The name only counts the first time, or for an admin. */
  async saveProfile(id: number, name: string, avatar: string) {
    await this.db.prepare('UPDATE accounts SET name = CASE WHEN named = 0 OR is_admin = 1 THEN ? ELSE name END, named = 1, avatar = ? WHERE id = ?').bind(name, avatar, id).run();
  }

  /** For admins only. Writes down who did it and the old name, so it can be put back. */
  async rename(admin: number, id: number, name: string, now = Date.now()): Promise<boolean> {
    if (!(await this.db.prepare('SELECT id FROM accounts WHERE id = ?').bind(id).first())) return false;
    await this.db.batch([
      this.db.prepare("INSERT INTO admin_actions (admin_id, action, target_id, before, at) SELECT ?, 'rename', id, name, ? FROM accounts WHERE id = ?").bind(admin, now, id),
      this.db.prepare('UPDATE accounts SET name = ?, named = 1 WHERE id = ?').bind(name, id),
    ]);
    return true;
  }

  /** Where to tell an admin about this new sign-in. Null for everyone else. */
  async adminEmail(session: string): Promise<string | null> {
    const found = await this.db.prepare('SELECT a.email FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ? AND a.is_admin = 1').bind(await sha256(session)).first<{ email: string | null }>();
    return found?.email ?? null;
  }

  /** For admins only. Newest first, after the person with number `before`. */
  async players(search: string, before: number | null): Promise<{ players: Player[]; more: boolean }> {
    const { results } = await this.db
      .prepare('SELECT id, name, avatar, is_admin AS admin, created_at AS at FROM accounts WHERE instr(lower(name), lower(?)) > 0 AND id < ? ORDER BY id DESC LIMIT ?')
      .bind(search, before ?? Number.MAX_SAFE_INTEGER, PLAYERS_PAGE + 1)
      .all<Omit<Player, 'admin'> & { admin: number }>();
    return { players: results.slice(0, PLAYERS_PAGE).map((p) => ({ ...p, admin: p.admin === 1 })), more: results.length > PLAYERS_PAGE };
  }

  async signOut(session: string) {
    await this.db.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha256(session)).run();
  }

  /** For a lost phone, or when someone else may have got in. */
  async signOutEverywhere(session: string) {
    await this.db.prepare('DELETE FROM sessions WHERE account_id = (SELECT account_id FROM sessions WHERE hash = ? AND expires_at > ?)').bind(await sha256(session), Date.now()).run();
  }
}
