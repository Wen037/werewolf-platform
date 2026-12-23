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
  async add({ type, bytes }: Picture, account: number | null, now = Date.now()): Promise<string> {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const id = [...hash.subarray(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
    await this.db.prepare('INSERT INTO pictures (id, account_id, type, bytes, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING').bind(id, account, type, bytes, now).run();
    return `pic:${id}`;
  }

  async mayAdd(account: number, now = Date.now()): Promise<boolean> {
    const row = await this.db.prepare('SELECT COUNT(*) AS n FROM pictures WHERE account_id = ? AND created_at > ?').bind(account, now - 24 * HOUR_MS).first<{ n: number }>();
    return row!.n < PER_DAY;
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
