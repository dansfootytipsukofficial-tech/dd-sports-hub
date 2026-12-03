CREATE TABLE accumulators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  day TEXT NOT NULL,
  combined_pct REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  settled_at INTEGER
);
--> statement-breakpoint
CREATE TABLE accumulator_legs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  accumulator_id INTEGER NOT NULL,
  fixture_id TEXT NOT NULL,
  league_name TEXT NOT NULL,
  home_team TEXT NOT NULL,
  away_team TEXT NOT NULL,
  pick_team TEXT NOT NULL,
  pick_outcome TEXT NOT NULL,
  pct INTEGER NOT NULL,
  kickoff TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT 'pending',
  actual_home INTEGER,
  actual_away INTEGER
);
