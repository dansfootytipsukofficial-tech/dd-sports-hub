DROP TABLE entries;
--> statement-breakpoint
CREATE TABLE snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,
  payload TEXT NOT NULL,
  source TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE tips (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  fixture_id TEXT,
  league_name TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  pick_label TEXT NOT NULL,
  pick_outcome TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  resulted_at INTEGER
);
--> statement-breakpoint
CREATE TABLE game_picks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  fixture_id TEXT NOT NULL,
  league_slug TEXT NOT NULL,
  league_name TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  kickoff TEXT NOT NULL,
  london_day TEXT NOT NULL,
  call_home INTEGER NOT NULL,
  call_away INTEGER NOT NULL,
  model_home INTEGER NOT NULL,
  model_away INTEGER NOT NULL,
  model_pick TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  points INTEGER,
  coins INTEGER,
  model_points INTEGER,
  actual_home INTEGER,
  actual_away INTEGER,
  settled_at INTEGER
);
