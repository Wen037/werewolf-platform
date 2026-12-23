import { randomToken } from './random.ts';

export const SESSION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Account {
  id: number;
  name: string;
  avatar: string;
}

/** Accounts and sign-ins in the D1 database. The tables are in migrations/. */
export class AccountStore {
  constructor(private db: D1Database) {}

  /** Returns a new session. The name and avatar are only used the first time someone signs in. */
  async signIn(googleId: string, name: string, avatar: string, now = Date.now()): Promise<string> {
    const session = randomToken();
    await this.db.batch([
      this.db.prepare('INSERT INTO accounts (google_id, name, avatar, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (google_id) DO NOTHING').bind(googleId, name, avatar, now),
      this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
      this.db.prepare('INSERT INTO sessions (hash, account_id, expires_at) SELECT ?, id, ? FROM accounts WHERE google_id = ?').bind(await hash(session), now + SESSION_DAYS * DAY_MS, googleId),
    ]);
    return session;
  }

  async find(session: string, now = Date.now()): Promise<Account | null> {
    return this.db
      .prepare('SELECT a.id, a.name, a.avatar FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ? AND s.expires_at > ?')
      .bind(await hash(session), now)
      .first<Account>();
  }

  async rename(id: number, name: string, avatar: string) {
    await this.db.prepare('UPDATE accounts SET name = ?, avatar = ? WHERE id = ?').bind(name, avatar, id).run();
  }

  async signOut(session: string) {
    await this.db.prepare('DELETE FROM sessions WHERE hash = ?').bind(await hash(session)).run();
  }
}

/** Only the hash is stored, so a leaked database cannot be used to sign in. */
async function hash(session: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
