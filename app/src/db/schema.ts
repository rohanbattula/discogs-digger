/** Migrations run in order; `PRAGMA user_version` records the last one applied. */
export const MIGRATIONS: string[] = [
  `
  CREATE TABLE sellers (
    username TEXT PRIMARY KEY COLLATE NOCASE,
    avatar_url TEXT,
    rating REAL,
    item_count INTEGER,
    total_listings INTEGER,
    pinned INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    last_synced_at TEXT,
    last_visited_at TEXT,
    capped INTEGER NOT NULL DEFAULT 0,
    limited_filtering INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE listings (
    id INTEGER PRIMARY KEY,
    seller TEXT NOT NULL COLLATE NOCASE,
    release_id INTEGER NOT NULL,
    status TEXT NOT NULL,
    has_release INTEGER NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX listings_by_seller ON listings (seller, status);
  CREATE INDEX listings_by_release ON listings (release_id);
  CREATE TABLE release_cache (
    release_id INTEGER PRIMARY KEY,
    dump_date TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE styles (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL
  );
  CREATE TABLE crate (
    listing_id INTEGER PRIMARY KEY,
    seller TEXT NOT NULL COLLATE NOCASE,
    added_at TEXT NOT NULL,
    snapshot TEXT NOT NULL
  );
  CREATE TABLE passed_releases (
    release_id INTEGER PRIMARY KEY,
    at TEXT NOT NULL
  );
  CREATE TABLE heard (
    listing_id INTEGER NOT NULL,
    video_id TEXT NOT NULL,
    at TEXT NOT NULL,
    PRIMARY KEY (listing_id, video_id)
  );
  CREATE TABLE digs (
    id TEXT PRIMARY KEY,
    seller TEXT NOT NULL COLLATE NOCASE,
    name TEXT NOT NULL,
    filters TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE kv (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  `,
  `
  ALTER TABLE sellers ADD COLUMN country TEXT;
  `,
];
