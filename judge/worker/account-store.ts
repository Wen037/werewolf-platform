import { sha256 } from './hash.ts';
import { randomToken } from './random.ts';

export const SESSION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Account {
  id: number;
  name: string;
  avatar: string;
  /** 1 when this account can sign in with Google. */
  google: number;
  googleAvatar: string | null;
}

/** Accounts and sign-ins in the D1 database. The tables are in migrations/. */
export class AccountStore {
  constructor(private db: D1Database) {}

  /**
   * Returns a new session. The name and avatar are only used the first time someone signs in.
   * `googleAvatar` then takes over, and follows the Google picture until the person picks something else. An uploaded picture always stays.
   * `email` is null unless Google vouches for it. It then joins the account already made with that address.
   */
  async signInWithGoogle(googleId: string, email: string | null, name: string, avatar: string, googleAvatar: string | null = null, now = Date.now()): Promise<string> {
    const session = randomToken();
    await this.db.batch([
      this.db.prepare('UPDATE accounts SET google_id = ? WHERE email = ? AND google_id IS NULL AND NOT EXISTS (SELECT 1 FROM accounts WHERE google_id = ?)').bind(googleId, email, googleId),
      this.db.prepare('INSERT INTO accounts (google_id, name, avatar, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (google_id) DO NOTHING').bind(googleId, name, avatar, now),
      this.db.prepare('UPDATE accounts SET email = ? WHERE google_id = ? AND email IS NULL AND NOT EXISTS (SELECT 1 FROM accounts WHERE email = ?)').bind(email, googleId, email),
      this.db
        .prepare(`UPDATE accounts SET google_avatar = ?1,
          avatar = CASE WHEN avatar = google_avatar OR (google_avatar IS NULL AND avatar NOT LIKE 'pic:%') THEN ?1 ELSE avatar END
          WHERE google_id = ?2 AND ?1 IS NOT NULL`)
        .bind(googleAvatar, googleId),
      ...(await this.newSession(session, 'google_id', googleId, now)),
    ]);
    return session;
  }

  /** Only call this once the person has proved that the address is theirs. */
  async signInWithEmail(email: string, name: string, avatar: string, now = Date.now()): Promise<{ session: string; isNew: boolean }> {
    const session = randomToken();
    const made = await this.db.prepare('INSERT INTO accounts (email, name, avatar, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (email) DO NOTHING RETURNING id').bind(email, name, avatar, now).first();
    await this.db.batch(await this.newSession(session, 'email', email, now));
    return { session, isNew: made !== null };
  }

  /** Only the hash is stored, so a leaked database cannot be used to sign in. */
  private async newSession(session: string, column: 'google_id' | 'email', value: string, now: number) {
    return [
      this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
      this.db.prepare(`INSERT INTO sessions (hash, account_id, expires_at) SELECT ?, id, ? FROM accounts WHERE ${column} = ?`).bind(await sha256(session), now + SESSION_DAYS * DAY_MS, value),
    ];
  }

  async find(session: string, now = Date.now()): Promise<Account | null> {
    return this.db
      .prepare('SELECT a.id, a.name, a.avatar, a.google_id IS NOT NULL AS google, a.google_avatar AS googleAvatar FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ? AND s.expires_at > ?')
      .bind(await sha256(session), now)
      .first<Account>();
  }

  async rename(id: number, name: string, avatar: string) {
    await this.db.prepare('UPDATE accounts SET name = ?, avatar = ? WHERE id = ?').bind(name, avatar, id).run();
  }

  async signOut(session: string) {
    await this.db.prepare('DELETE FROM sessions WHERE hash = ?').bind(await sha256(session)).run();
  }
}
