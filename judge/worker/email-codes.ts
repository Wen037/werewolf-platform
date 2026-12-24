import { CODE_WAIT_SECONDS } from '../shared/protocol.ts';
import { sha256 } from './hash.ts';
import { network } from './network.ts';
import { randomBelow, randomToken } from './random.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
/** Friends at one table share an IP address, so its limits are wider. */
export const LIMITS = { emailHour: 5, emailDay: 10, ipHour: 20, ipDay: 40 };

/** The codes sent by email. The table is in migrations/. */
export class EmailCodes {
  constructor(private db: D1Database) {}

  /**
   * Gives no code when too many were sent to this address, or asked for from this IP address.
   * `wait` is then the seconds until this address may have another, or 0 when it is one of the limits by the hour or day.
   */
  async create(email: string, ip: string, now = Date.now()): Promise<{ token: string; code: string } | { wait: number }> {
    const token = randomToken();
    const code = String(randomBelow(1_000_000)).padStart(6, '0');
    const ipHash = await sha256(network(ip));
    await this.db.prepare('DELETE FROM email_codes WHERE created_at <= ?').bind(now - DAY).run();
    const sent = (column: 'email' | 'ip_hash') => `(SELECT COUNT(*) FROM email_codes WHERE ${column} = ? AND created_at > ?) < ?`;
    // Counting and adding in one statement, so asking many times at once does not get past the limits.
    const soon = now - CODE_WAIT_SECONDS * SECOND;
    const added = await this.db
      .prepare(`INSERT INTO email_codes (token_hash, email, code_hash, ip_hash, tries_left, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE ${[sent('email'), sent('email'), sent('email'), sent('ip_hash'), sent('ip_hash')].join(' AND ')} RETURNING 1 AS ok`)
      .bind(
        await sha256(token), email, await codeHash(token, code), ipHash, CODE_TRIES, now,
        email, soon, 1, email, now - HOUR, LIMITS.emailHour, email, now - DAY, LIMITS.emailDay,
        ipHash, now - HOUR, LIMITS.ipHour, ipHash, now - DAY, LIMITS.ipDay,
      )
      .first();
    if (added) return { token, code };
    const last = await this.db.prepare('SELECT MAX(created_at) AS at FROM email_codes WHERE email = ? AND created_at > ?').bind(email, soon).first<{ at: number | null }>();
    return { wait: typeof last?.at === 'number' ? Math.ceil((last.at - soon) / SECOND) : 0 };
  }

  /** Forgets a code that could not be sent, so it does not count towards the limits. */
  async drop(token: string) {
    await this.db.prepare('DELETE FROM email_codes WHERE token_hash = ?').bind(await sha256(token)).run();
  }

  /** Returns the proved address. `gone` means a new code is needed. */
  async check(token: string, code: string, now = Date.now()): Promise<{ email: string } | 'wrongCode' | 'codeGone'> {
    const tokenHash = await sha256(token);
    const row = await this.db
      .prepare('UPDATE email_codes SET tries_left = tries_left - 1 WHERE token_hash = ? AND tries_left > 0 AND created_at > ? RETURNING email, code_hash, tries_left')
      .bind(tokenHash, now - CODE_MINUTES * MINUTE)
      .first<{ email: string; code_hash: string; tries_left: number }>();
    if (!row) return 'codeGone';
    if (row.code_hash !== (await codeHash(token, code))) return row.tries_left ? 'wrongCode' : 'codeGone';
    await this.db.prepare('UPDATE email_codes SET tries_left = 0 WHERE token_hash = ?').bind(tokenHash).run();
    return { email: row.email };
  }
}

/** Six digits are quick to guess from a plain hash. The token is not in the database, so this one cannot be. */
const codeHash = (token: string, code: string) => sha256(`${token}:${code}`);

/** Lower case, or null when it is not an address. */
export function cleanEmail(value: unknown): string | null {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return email.length <= 254 && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@([a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(email) ? email : null;
}
