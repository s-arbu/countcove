export type Mode = 'badge' | 'browser' | 'server';

export interface Counter {
  id: string;
  label: string;
  mode: Mode;
  value: number;
}

export interface Env {
  ADMIN_TOKEN?: string;
  REQUEST_LIMIT: { limit(input: { key: string }): Promise<{ success: boolean }> };
  DB: {
    prepare(sql: string): {
      bind(...values: (string | number | null)[]): {
        first<T>(): Promise<T | null>;
      };
    };
  };
}

export const publicFields = 'id, label, mode, value';

export async function record(env: Env, id: string, keyHash: string, mode: Mode, origin: string | null) {
  const match = 'id = ?1 AND key_hash = ?2 AND mode = ?3 AND origin IS ?4 AND active = 1';
  const recorded = await env.DB.prepare(`
    UPDATE counters
    SET value = value + 1,
        day_hits = CASE WHEN write_day = date('now') THEN day_hits + 1 ELSE 1 END,
        write_day = date('now')
    WHERE ${match}
      AND (write_day <> date('now') OR day_hits < daily_limit)
      AND value < 9007199254740991
    RETURNING ${publicFields}
  `).bind(id, keyHash, mode, origin).first<Counter>();
  if (recorded) return { counter: recorded, recorded: true };

  const counter = await env.DB.prepare(`
    SELECT ${publicFields} FROM counters WHERE ${match}
  `).bind(id, keyHash, mode, origin).first<Counter>();
  return { counter, recorded: false };
}
