const HOUR_MS = 60 * 60 * 1000;
const PER_DAY = 10;

export interface Picture {
  type: string;
  bytes: Uint8Array;
}

/** Profile pictures in the D1 database. They never change, because the id comes from the bytes. */
export class PictureStore {
  constructor(private db: D1Database) {}

  async find(id: string): Promise<Picture | null> {
    const row = await this.db.prepare('SELECT type, bytes FROM pictures WHERE id = ?').bind(id).first<{ type: string; bytes: Iterable<number> }>();
    // D1 gives the bytes as a plain list of numbers.
    return row && { type: row.type, bytes: Uint8Array.from(row.bytes) };
  }

  /** Returns the avatar text. `account` is null for a picture from Google. The caller has checked the type. */
  /** Null when this account has added enough for today. */
  async add({ type, bytes }: Picture, account: number | null, now = Date.now()): Promise<string | null> {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const id = [...hash.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
    // Counting and adding in one statement, so sending many at once does not get past the limit.
    await this.db
      .prepare('INSERT INTO pictures (id, account_id, type, bytes, created_at) SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM pictures WHERE account_id = ? AND created_at > ?) < ? ON CONFLICT (id) DO NOTHING')
      .bind(id, account, type, bytes, now, account, now - 24 * HOUR_MS, PER_DAY)
      .run();
    // Someone may have added the same picture before.
    return (await this.db.prepare('SELECT 1 AS ok FROM pictures WHERE id = ?').bind(id).first()) && `pic:${id}`;
  }

}

/** Goes by the bytes and not by what the sender says. SVG is left out because it can hold scripts. */
export function pictureType(bytes: Uint8Array): string | null {
  const text = String.fromCharCode(...bytes.subarray(0, 12));
  if (text.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (text.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (text.startsWith('RIFF') && text.endsWith('WEBP')) return 'image/webp';
  return null;
}
