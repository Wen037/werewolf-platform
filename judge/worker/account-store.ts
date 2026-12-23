import { randomToken } from './random.ts';

export const SESSION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface Account {
  id: number;
  name: string;
  avatar: string;
}

export type Sql = (query: string, ...values: (string | number)[]) => Record<string, unknown>[];

export class AccountStore {
  constructor(private sql: Sql) {
    sql(`CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY, google_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, avatar TEXT NOT NULL, created_at INTEGER NOT NULL)`);
    sql(`CREATE TABLE IF NOT EXISTS sessions (
      hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), expires_at INTEGER NOT NULL)`);
  }

  /** Returns a new session. The name and avatar are only used the first time someone signs in. */
  async signIn(googleId: string, name: string, avatar: string, now: number): Promise<string> {
    const session = randomToken();
    const key = await hash(session);
    this.sql('INSERT INTO accounts (google_id, name, avatar, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (google_id) DO NOTHING', googleId, name, avatar, now);
    const [{ id }] = this.sql('SELECT id FROM accounts WHERE google_id = ?', googleId) as [{ id: number }];
    this.sql('DELETE FROM sessions WHERE expires_at <= ?', now);
    this.sql('INSERT INTO sessions (hash, account_id, expires_at) VALUES (?, ?, ?)', key, id, now + SESSION_DAYS * DAY_MS);
    return session;
  }

  async find(session: string, now: number): Promise<Account | null> {
    const [row] = this.sql(
      'SELECT a.id, a.name, a.avatar FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.hash = ? AND s.expires_at > ?',
      await hash(session), now,
    );
    return row ? ({ ...row } as unknown as Account) : null;
  }

  rename(id: number, name: string, avatar: string) {
    this.sql('UPDATE accounts SET name = ?, avatar = ? WHERE id = ?', name, avatar, id);
  }

  async signOut(session: string) {
    this.sql('DELETE FROM sessions WHERE hash = ?', await hash(session));
  }
}

/** Only the hash is stored, so a leaked database cannot be used to sign in. */
async function hash(session: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(session));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
