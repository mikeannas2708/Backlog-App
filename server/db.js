import { DatabaseSync } from 'node:sqlite';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw_hash TEXT NOT NULL,
  steam_id TEXT, steam_key TEXT, ra_user TEXT, ra_key TEXT,
  share_backlog INTEGER NOT NULL DEFAULT 1,
  share_done INTEGER NOT NULL DEFAULT 1,
  share_wishlist INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS games (
  id INTEGER PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('steam','ra','manual')),
  ext_id TEXT NOT NULL,
  owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  cover TEXT, header TEXT, description TEXT, description_source TEXT,
  genres TEXT NOT NULL DEFAULT '[]',
  trailer TEXT, platform TEXT, developer TEXT, released TEXT, guide_url TEXT,
  price TEXT, price_at INTEGER NOT NULL DEFAULT 0, meta_at INTEGER NOT NULL DEFAULT 0,
  UNIQUE (source, ext_id)
);
CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('backlog','playing','done','dropped','wishlist')),
  rating REAL CHECK (rating IS NULL OR (rating BETWEEN 0.5 AND 5 AND rating * 2 = CAST(rating * 2 AS INTEGER))),
  notes TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  guides TEXT NOT NULL DEFAULT '[]',
  trailer_url TEXT, description TEXT,
  created_at INTEGER NOT NULL, finished_at INTEGER,
  UNIQUE (user_id, game_id)
);
CREATE TABLE IF NOT EXISTS achievement_cache (
  game_id INTEGER PRIMARY KEY REFERENCES games(id) ON DELETE CASCADE,
  items TEXT NOT NULL, fetched_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS missable (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  ach_id TEXT NOT NULL,
  PRIMARY KEY (user_id, game_id, ach_id)
);
CREATE TABLE IF NOT EXISTS friendships (
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  accepted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (from_id, to_id), CHECK (from_id <> to_id)
);
CREATE TABLE IF NOT EXISTS recommendations (
  id INTEGER PRIMARY KEY,
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  message TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'new' CHECK (state IN ('new','accepted','dismissed')),
  created_at INTEGER NOT NULL,
  UNIQUE (from_id, to_id, game_id)
);
CREATE INDEX IF NOT EXISTS entries_user ON entries(user_id, status);
CREATE INDEX IF NOT EXISTS recs_to ON recommendations(to_id, state);
`;

export function openDb(file) {
  const raw = new DatabaseSync(file);
  raw.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');
  raw.exec(SCHEMA);
  return {
    get: (sql, ...p) => raw.prepare(sql).get(...p),
    all: (sql, ...p) => raw.prepare(sql).all(...p),
    run: (sql, ...p) => raw.prepare(sql).run(...p),
    close: () => raw.close(),
  };
}
