import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

/** The real tables in memory, behind the few D1 calls that the worker uses. */
export function database() {
  const sqlite = new DatabaseSync(':memory:');
  for (const file of readdirSync('migrations').sort()) sqlite.exec(readFileSync(`migrations/${file}`, 'utf8'));
  const prepare = (query: string, values: SQLInputValue[] = []) => ({
    bind: (...v: SQLInputValue[]) => prepare(query, v),
    first: async () => {
      const row = sqlite.prepare(query).get(...values);
      return row ? { ...row } : null;
    },
    all: async () => ({ results: sqlite.prepare(query).all(...values).map((row) => ({ ...row })) }),
    run: async () => void sqlite.prepare(query).run(...values),
  });
  const batch = async (all: ReturnType<typeof prepare>[]) => {
    sqlite.exec('BEGIN');
    try {
      for (const statement of all) await statement.run();
      sqlite.exec('COMMIT');
    } catch (e) {
      sqlite.exec('ROLLBACK');
      throw e;
    }
  };
  return { sqlite, db: { prepare, batch } as unknown as D1Database };
}
