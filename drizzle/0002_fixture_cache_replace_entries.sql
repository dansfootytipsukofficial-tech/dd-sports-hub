DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE fixture_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
