// DD Sports Hub — server actions.
//
// The API-Football key lives ONLY in this server file. The client imports
// this module's types only (`import type`), so the key never enters the
// client bundle, the page source, or any browser. All upstream calls happen
// here, server-side, and results are cached in ctx.db so every viewer
// shares one upstream call per minute (free plan: 100 requests/day).

import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { eq, lt } from "drizzle-orm";
import * as schema from "./schema";

const API_FOOTBALL_KEY = process.env.API_FOOTBALL_KEY ?? "";
const API_BASE = "https://v3.football.api-sports.io";
const STALE_MS = 60_000;

const EXCLUDED_COUNTRIES = new Set(["Japan", "Thailand", "India"]);

// User's league order: Champions League, Premier League, La Liga, Serie A,
// Bundesliga, Ligue 1, then other European leagues, South American leagues,
// then cups and everything else.
const LEAGUE_PRIORITY: Record<number, number> = {
  2: 0, // UEFA Champions League
  39: 1, // Premier League
  140: 2, // La Liga
  135: 3, // Serie A
  78: 4, // Bundesliga
  61: 5, // Ligue 1
};

const EUROPEAN_COUNTRIES = new Set([
  "England", "Scotland", "Wales", "Ireland", "Northern-Ireland", "Spain",
  "Italy", "Germany", "France", "Portugal", "Netherlands", "Belgium",
  "Turkey", "Greece", "Czech-Republic", "Austria", "Switzerland", "Denmark",
  "Norway", "Sweden", "Finland", "Iceland", "Poland", "Croatia", "Serbia",
  "Ukraine", "Russia", "Romania", "Bulgaria", "Hungary", "Slovakia",
  "Slovenia", "Bosnia", "Bosnia-and-Herzegovina", "Montenegro", "Albania",
  "Macedonia", "North-Macedonia", "Moldova", "Belarus", "Lithuania",
  "Latvia", "Estonia", "Cyprus", "Malta", "Luxembourg", "Andorra",
  "Gibraltar", "Faroe-Islands", "Liechtenstein", "San-Marino", "Kosovo",
  "Georgia", "Armenia", "Azerbaijan", "Kazakhstan", "Israel",
]);

const SOUTH_AMERICAN_COUNTRIES = new Set([
  "Brazil", "Argentina", "Colombia", "Chile", "Uruguay", "Peru", "Ecuador",
  "Paraguay", "Bolivia", "Venezuela",
]);

function isCupName(name: string): boolean {
  return /cup|trophy|copa|uefa|champions league|europa|conference|supercup|super cup|shield/i.test(
    name,
  );
}

function leagueRank(leagueId: number, name: string, country: string): number {
  const priority = LEAGUE_PRIORITY[leagueId];
  if (priority !== undefined) return priority;
  const cup = isCupName(name);
  if (EUROPEAN_COUNTRIES.has(country)) return cup ? 30 : 10;
  if (SOUTH_AMERICAN_COUNTRIES.has(country)) return cup ? 31 : 20;
  if (country === "World") return 32;
  return cup ? 33 : 40;
}

const LIVE_STATUSES = new Set([
  "1H", "2H", "HT", "ET", "BT", "P", "LIVE", "INT",
]);

const teamSchema = z.object({
  name: z.string(),
  logo: z.string().nullable(),
});

const eventSchema = z.object({
  minute: z.number(),
  extra: z.number().nullable(),
  teamName: z.string(),
  player: z.string(),
  type: z.string(),
  detail: z.string(),
});

const fixtureSchema = z.object({
  id: z.number(),
  kickoff: z.string(),
  statusShort: z.string(),
  statusLong: z.string(),
  elapsed: z.number().nullable(),
  home: teamSchema,
  away: teamSchema,
  homeGoals: z.number().nullable(),
  awayGoals: z.number().nullable(),
  events: z.array(eventSchema),
});

const leagueGroupSchema = z.object({
  leagueId: z.number(),
  name: z.string(),
  country: z.string(),
  logo: z.string().nullable(),
  fixtures: z.array(fixtureSchema),
});

type FixtureOut = z.infer<typeof fixtureSchema>;
type LeagueGroupOut = z.infer<typeof leagueGroupSchema>;

interface DayPayload {
  date: string;
  liveCount: number;
  leagues: LeagueGroupOut[];
}

interface ApiFixture {
  fixture?: {
    id?: number;
    date?: string;
    status?: { long?: string; short?: string; elapsed?: number | null };
  };
  league?: {
    id?: number;
    name?: string;
    country?: string;
    logo?: string | null;
  };
  teams?: {
    home?: { name?: string; logo?: string | null };
    away?: { name?: string; logo?: string | null };
  };
  goals?: { home?: number | null; away?: number | null };
  events?: Array<{
    time?: { elapsed?: number; extra?: number | null };
    team?: { name?: string };
    player?: { name?: string | null };
    type?: string;
    detail?: string;
  }>;
}

function shapeApiFootball(date: string, raw: unknown): DayPayload {
  const root = raw as { response?: ApiFixture[] };
  const fixtures = Array.isArray(root.response) ? root.response : [];
  const groups = new Map<string, LeagueGroupOut & { rank: number }>();
  let liveCount = 0;

  for (const item of fixtures) {
    const league = item.league;
    const country = league?.country ?? "";
    if (EXCLUDED_COUNTRIES.has(country)) continue;
    const leagueId = league?.id ?? 0;
    const leagueName = league?.name ?? "Football";
    const key = `${leagueId}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        leagueId,
        name: leagueName,
        country,
        logo: league?.logo ?? null,
        fixtures: [],
        rank: leagueRank(leagueId, leagueName, country),
      };
      groups.set(key, group);
    }
    const statusShort = item.fixture?.status?.short ?? "NS";
    if (LIVE_STATUSES.has(statusShort)) liveCount += 1;
    const fixture: FixtureOut = {
      id: item.fixture?.id ?? 0,
      kickoff: item.fixture?.date ?? "",
      statusShort,
      statusLong: item.fixture?.status?.long ?? "",
      elapsed: item.fixture?.status?.elapsed ?? null,
      home: {
        name: item.teams?.home?.name ?? "Home",
        logo: item.teams?.home?.logo ?? null,
      },
      away: {
        name: item.teams?.away?.name ?? "Away",
        logo: item.teams?.away?.logo ?? null,
      },
      homeGoals: item.goals?.home ?? null,
      awayGoals: item.goals?.away ?? null,
      events: (item.events ?? []).map((e) => ({
        minute: e.time?.elapsed ?? 0,
        extra: e.time?.extra ?? null,
        teamName: e.team?.name ?? "",
        player: e.player?.name ?? "",
        type: e.type ?? "",
        detail: e.detail ?? "",
      })),
    };
    group.fixtures.push(fixture);
  }

  const leagues = [...groups.values()]
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .map(({ rank: _rank, ...rest }) => ({
      ...rest,
      fixtures: rest.fixtures.sort((a, b) => {
        const aLive = LIVE_STATUSES.has(a.statusShort) ? 0 : 1;
        const bLive = LIVE_STATUSES.has(b.statusShort) ? 0 : 1;
        if (aLive !== bLive) return aLive - bLive;
        return a.kickoff.localeCompare(b.kickoff);
      }),
    }));

  return { date, liveCount, leagues };
}

async function fetchApiFootball(date: string): Promise<DayPayload> {
  const res = await fetch(`${API_BASE}/fixtures?date=${date}`, {
    headers: { "x-apisports-key": API_FOOTBALL_KEY },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`API-Football HTTP ${res.status}`);
  const json: unknown = await res.json();
  const errors = (json as { errors?: unknown }).errors;
  const messages: string[] = Array.isArray(errors)
    ? errors.map((e) => String(e))
    : errors != null && typeof errors === "object"
      ? Object.values(errors as Record<string, unknown>).map((e) => String(e))
      : [];
  if (messages.length > 0) {
    // Surface the provider's own reason (e.g. account suspended, quota
    // exhausted) so the failure is diagnosable instead of silent.
    throw new Error(`API-Football: ${messages.join("; ")}`);
  }
  return shapeApiFootball(date, json);
}

const getFixturesResponse = z.object({
  date: z.string(),
  source: z.enum(["api-football", "cache"]),
  asOf: z.string(),
  liveCount: z.number(),
  leagues: z.array(leagueGroupSchema),
  error: z.string().nullable(),
});

export const Actions = {
  getFixtures: defineAction({
    description:
      "Returns live and scheduled football fixtures for one date (YYYY-MM-DD), grouped by league in DD Sports Hub order, fetched server-side from API-Football only (no backup feed).",
    request: z.object({
      date: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
      force: z.boolean().default(false),
    }),
    response: getFixturesResponse,
    async handler(
      ctx,
      args,
    ): Promise<z.infer<typeof getFixturesResponse>> {
      const db = ctx.db<typeof schema>();
      const cacheKey = `date:${args.date}`;
      const cachedRows = await db
        .select()
        .from(schema.fixtureCache)
        .where(eq(schema.fixtureCache.cacheKey, cacheKey))
        .limit(1);
      const cached = cachedRows[0];
      const now = Date.now();

      if (
        cached &&
        !args.force &&
        now - cached.fetchedAt.getTime() < STALE_MS
      ) {
        const payload = JSON.parse(cached.payload) as DayPayload;
        return {
          ...payload,
          source: "cache",
          asOf: cached.fetchedAt.toISOString(),
          error: null,
        };
      }

      try {
        const payload = await fetchApiFootball(args.date);
        const fetchedAt = new Date();
        await db
          .insert(schema.fixtureCache)
          .values({
            cacheKey,
            payload: JSON.stringify(payload),
            fetchedAt,
          })
          .onConflictDoUpdate({
            target: schema.fixtureCache.cacheKey,
            set: { payload: JSON.stringify(payload), fetchedAt },
          });
        await db
          .delete(schema.fixtureCache)
          .where(
            lt(
              schema.fixtureCache.fetchedAt,
              new Date(now - 3 * 24 * 60 * 60 * 1000),
            ),
          );
        return {
          ...payload,
          source: "api-football",
          asOf: fetchedAt.toISOString(),
          error: null,
        };
      } catch (err) {
        // No backup feed (user's explicit instruction): API-Football is the
        // only source. Fall back to the last good snapshot for this date if
        // one exists; otherwise surface the provider's real error.
        if (cached) {
          const payload = JSON.parse(cached.payload) as DayPayload;
          return {
            ...payload,
            source: "cache",
            asOf: cached.fetchedAt.toISOString(),
            error: null,
          };
        }
        const reason =
          err instanceof Error ? err.message : "unknown error";
        return {
          date: args.date,
          source: "api-football",
          asOf: new Date().toISOString(),
          liveCount: 0,
          leagues: [],
          error: `Live scores are unavailable right now (${reason}). Tap retry in a moment.`,
        };
      }
    },
  }),
} satisfies ActionsModule;
