CREATE TABLE counters (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('badge', 'browser', 'server')),
  origin TEXT,
  key_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  value INTEGER NOT NULL DEFAULT 0 CHECK (value BETWEEN 0 AND 9007199254740991),
  daily_limit INTEGER NOT NULL CHECK (daily_limit BETWEEN 1 AND 10000),
  write_day TEXT NOT NULL DEFAULT '',
  day_hits INTEGER NOT NULL DEFAULT 0 CHECK (day_hits >= 0),
  CHECK ((mode = 'browser') = (origin IS NOT NULL))
) WITHOUT ROWID;
