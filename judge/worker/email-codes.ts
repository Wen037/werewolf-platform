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
/**
 * For everyone together in 24 hours. Resend sends 100 a day, and changing addresses gets past every other limit.
 * New addresses stop first, so that someone who uses them all up does not lock out the people who already have an account.
 */
export const SITE_DAY = { warn: 40, newcomers: 60, all: 90 };

/** The codes sent by email. The table is in migrations/. */
export class EmailCodes {
  constructor(private db: D1Database) {}

  /**
   * `full` when the whole site has sent enough for today.
   * Gives no code either when too many were sent to this address, or asked for from this IP address.
   * `wait` is then the seconds until this address may have another, or 0 when it is one of the limits by the hour or day.
   */
  async create(email: string, ip: string, now = Date.now()): Promise<{ token: string; code: string } | { wait: number } | 'full'> {
    const token = randomToken();
    const code = String(randomBelow(1_000_000)).padStart(6, '0');
    const ipHash = await sha256(network(ip));
    await this.db.prepare('DELETE FROM email_codes WHERE created_at <= ?').bind(now - DAY).run();
    const sent = (column: 'email' | 'ip_hash') => `(SELECT COUNT(*) FROM email_codes WHERE ${column} = ? AND created_at > ?) < ?`;
    const room = `(SELECT COUNT(*) FROM email_codes WHERE created_at > ?) < CASE WHEN EXISTS (SELECT 1 FROM accounts WHERE email = ?) THEN ${SITE_DAY.all} ELSE ${SITE_DAY.newcomers} END`;
    // Counting and adding in one statement, so asking many times at once does not get past the limits.
    const soon = now - CODE_WAIT_SECONDS * SECOND;
    const added = await this.db
      .prepare(`INSERT INTO email_codes (token_hash, email, code_hash, ip_hash, tries_left, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE ${[sent('email'), sent('email'), sent('email'), sent('ip_hash'), sent('ip_hash'), room].join(' AND ')} RETURNING 1 AS ok`)
      .bind(
        await sha256(token), email, await codeHash(token, code), ipHash, CODE_TRIES, now,
        email, soon, 1, email, now - HOUR, LIMITS.emailHour, email, now - DAY, LIMITS.emailDay,
        ipHash, now - HOUR, LIMITS.ipHour, ipHash, now - DAY, LIMITS.ipDay,
        now - DAY, email,
      )
      .first();
    if (added) return { token, code };
    const last = await this.db.prepare('SELECT MAX(created_at) AS at FROM email_codes WHERE email = ? AND created_at > ?').bind(email, soon).first<{ at: number | null }>();
    if (typeof last?.at === 'number') return { wait: Math.ceil((last.at - soon) / SECOND) };
    const free = await this.db.prepare(`SELECT ${room} AS ok`).bind(now - DAY, email).first<{ ok: number }>();
    return free?.ok ? { wait: 0 } : 'full';
  }

  /** The addresses of the admins, once a day, when many codes were sent. Otherwise nobody. */
  async warn(now = Date.now()): Promise<string[]> {
    const first = await this.db
      .prepare(`INSERT INTO alerts (name, sent_at) SELECT 'codes', ? WHERE (SELECT COUNT(*) FROM email_codes WHERE created_at > ?) >= ${SITE_DAY.warn} ON CONFLICT (name) DO UPDATE SET sent_at = excluded.sent_at WHERE alerts.sent_at <= ? RETURNING 1 AS ok`)
      .bind(now, now - DAY, now - DAY)
      .first();
    if (!first) return [];
    console.warn('Many sign-in codes today', SITE_DAY.warn);
    const { results } = await this.db.prepare('SELECT email FROM accounts WHERE is_admin = 1 AND email IS NOT NULL').all<{ email: string }>();
    return results.map((a) => a.email);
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
