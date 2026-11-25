import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Server-side cache for API-Football day snapshots. One row per date key,
// overwritten in place so every viewer shares a single upstream call per
// staleness window (protects the 100 requests/day free-plan quota).
export const fixtureCache = sqliteTable("fixture_cache", {
  cacheKey: text("cache_key").primaryKey(),
  payload: text("payload").notNull(),
  fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }).notNull(),
});
