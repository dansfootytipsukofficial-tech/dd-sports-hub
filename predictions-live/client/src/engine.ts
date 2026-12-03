// Client-side engine for DD Sports Hub Predictions Live (public static build).
//
// Port of the server actions from the Muse space version, running entirely
// in the visitor's browser:
// - Fixtures/scores come from ESPN's public scoreboard API, fetched with a
//   plain browser fetch (no custom headers — a custom User-Agent would
//   trigger a preflight ESPN rejects with 403; simple GETs get
//   Access-Control-Allow-Origin: *). Standings come from ESPN's public
//   standings endpoint the same way.
// - The stats engine turns form, season record and league position into
//   1X2 probabilities and a most likely correct score. Reasons come from
//   the plain stats template ONLY — there is no AI reason writer outside
//   Muse, and no local Ollama probe (the public site must not probe a
//   visitor's localhost).
// - The record tracks itself: at every refresh the computer logs its own
//   picks as tips and settles every pending tip, game pick and acca leg
//   from the real full-time scores. If ESPN fails completely, the last
//   stored snapshot stays and is flagged stale.
// - Storage is localStorage (key "dd-predictions-v1"), so each visitor
//   builds their own record on their own device. There is no shared
//   server record. Outside a browser (e.g. a Bun verification script)
//   an in-memory store is used instead.

/* ------------------------------------------------------------------ */
/* Store (localStorage-backed, in-memory fallback)                     */
/* ------------------------------------------------------------------ */

export const STORE_KEY = "dd-predictions-v1";

export interface SnapshotRow {
  id: number;
  day: string; // Europe/London calendar day, YYYY-MM-DD
  payload: SnapshotPayload;
  source: "espn" | "cache";
  fetchedAt: string; // ISO instant
}

export interface TipRow {
  id: number;
  createdAt: string; // ISO instant
  fixtureId: string | null;
  source: "auto" | "manual";
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  pickLabel: string;
  pickOutcome: Outcome;
  status: "pending" | "landed" | "lost" | "void";
  resultedAt: string | null;
}

export interface GamePickRow {
  id: number;
  createdAt: string;
  fixtureId: string;
  leagueSlug: string;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  kickoff: string; // ISO instant
  londonDay: string; // YYYY-MM-DD in Europe/London
  callHome: number;
  callAway: number;
  modelHome: number;
  modelAway: number;
  modelPick: Outcome;
  status: "open" | "settled";
  points: number | null;
  coins: number | null;
  modelPoints: number | null;
  actualHome: number | null;
  actualAway: number | null;
  settledAt: string | null;
}

export interface AccumulatorRow {
  id: number;
  createdAt: string;
  day: string; // Europe/London calendar day, YYYY-MM-DD
  combinedPct: number; // legs' percentages multiplied together, as a %
  status: "pending" | "win" | "lose";
  settledAt: string | null;
}

export interface AccumulatorLegRow {
  id: number;
  accumulatorId: number;
  fixtureId: string;
  leagueName: string;
  homeTeam: string;
  awayTeam: string;
  pickTeam: string; // the team picked to win
  pickOutcome: "home" | "away";
  pct: number; // engine percentage for this pick at build time
  kickoff: string; // ISO instant
  result: "pending" | "won" | "lost";
  actualHome: number | null;
  actualAway: number | null;
}

export interface Store {
  snapshots: SnapshotRow[];
  meta: Record<string, string>;
  tips: TipRow[];
  gamePicks: GamePickRow[];
  accumulators: AccumulatorRow[];
  accumulatorLegs: AccumulatorLegRow[];
  nextId: number;
}

function freshStore(): Store {
  return {
    snapshots: [],
    meta: {},
    tips: [],
    gamePicks: [],
    accumulators: [],
    accumulatorLegs: [],
    nextId: 1,
  };
}

let memoryStore: Store | null = null;
let cachedStore: Store | null = null;

function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage !== null;
  } catch {
    return false;
  }
}

function loadStore(): Store {
  if (cachedStore) return cachedStore;
  if (hasLocalStorage()) {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Store>;
        const store: Store = {
          ...freshStore(),
          ...parsed,
          snapshots: Array.isArray(parsed.snapshots) ? parsed.snapshots : [],
          meta: parsed.meta ?? {},
          tips: Array.isArray(parsed.tips) ? parsed.tips : [],
          gamePicks: Array.isArray(parsed.gamePicks) ? parsed.gamePicks : [],
          accumulators: Array.isArray(parsed.accumulators) ? parsed.accumulators : [],
          accumulatorLegs: Array.isArray(parsed.accumulatorLegs) ? parsed.accumulatorLegs : [],
          nextId: typeof parsed.nextId === "number" && parsed.nextId > 0 ? parsed.nextId : 1,
        };
        cachedStore = store;
        return store;
      }
    } catch {
      // Corrupt stored data: start fresh rather than crash the page.
    }
  }
  if (!memoryStore) memoryStore = freshStore();
  cachedStore = memoryStore;
  return cachedStore;
}

function saveStore(): void {
  const store = cachedStore;
  if (!store) return;
  if (hasLocalStorage()) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {
      // Storage full or unavailable: keep the in-memory copy.
    }
  }
}

/** Test/verification helper: wipe the stored record and start fresh. */
export function resetStore(): void {
  memoryStore = freshStore();
  cachedStore = memoryStore;
  if (hasLocalStorage()) {
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      // Ignore.
    }
  }
}

function nextId(): number {
  const store = loadStore();
  const id = store.nextId;
  store.nextId = id + 1;
  return id;
}

function getMeta(key: string): string | null {
  return loadStore().meta[key] ?? null;
}

function setMeta(key: string, value: string): void {
  loadStore().meta[key] = value;
  saveStore();
}

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const ESPN_BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer";

// (display name, country, ESPN slug) — Champions League first, then the
// other competitions in LiveScore order: European competitions, the big
// European leagues and their second tiers, the wider mainstream European
// leagues, Saudi / MLS / Liga MX, the South American leagues, then the
// domestic cups. No Japanese, Indian or Thai leagues. Every slug below
// was tested against ESPN's scoreboard endpoint on 2026-12-03 and
// returned real data; slugs ESPN does not serve (Polish Ekstraklasa,
// Taça de Portugal, Turkish Cup, Belgian Cup, Scottish League Cup,
// Czech Cup, Copa do Brasil, the Croatian / Ukrainian / Hungarian /
// Serbian top flights) were left out rather than guessed.
export const LEAGUES: Array<{ name: string; country: string; slug: string }> = [
  { name: "UEFA Champions League", country: "World", slug: "uefa.champions" },
  { name: "UEFA Europa League", country: "World", slug: "uefa.europa" },
  { name: "UEFA Conference League", country: "World", slug: "uefa.europa.conf" },
  { name: "UEFA Nations League", country: "World", slug: "uefa.nations" },
  { name: "Premier League", country: "England", slug: "eng.1" },
  { name: "English Championship", country: "England", slug: "eng.2" },
  { name: "English League One", country: "England", slug: "eng.3" },
  { name: "English League Two", country: "England", slug: "eng.4" },
  { name: "La Liga", country: "Spain", slug: "esp.1" },
  { name: "Spanish Segunda División", country: "Spain", slug: "esp.2" },
  { name: "Serie A", country: "Italy", slug: "ita.1" },
  { name: "Italian Serie B", country: "Italy", slug: "ita.2" },
  { name: "Bundesliga", country: "Germany", slug: "ger.1" },
  { name: "German 2. Bundesliga", country: "Germany", slug: "ger.2" },
  { name: "Ligue 1", country: "France", slug: "fra.1" },
  { name: "French Ligue 2", country: "France", slug: "fra.2" },
  { name: "Dutch Eredivisie", country: "Netherlands", slug: "ned.1" },
  { name: "Portuguese Primeira Liga", country: "Portugal", slug: "por.1" },
  { name: "Turkish Süper Lig", country: "Turkey", slug: "tur.1" },
  { name: "Belgian Pro League", country: "Belgium", slug: "bel.1" },
  { name: "Austrian Bundesliga", country: "Austria", slug: "aut.1" },
  { name: "Swiss Super League", country: "Switzerland", slug: "sui.1" },
  { name: "Greek Super League", country: "Greece", slug: "gre.1" },
  { name: "Danish Superliga", country: "Denmark", slug: "den.1" },
  { name: "Swedish Allsvenskan", country: "Sweden", slug: "swe.1" },
  { name: "Norwegian Eliteserien", country: "Norway", slug: "nor.1" },
  { name: "Russian Premier League", country: "Russia", slug: "rus.1" },
  { name: "Romanian Liga 1", country: "Romania", slug: "rou.1" },
  { name: "Israeli Premier League", country: "Israel", slug: "isr.1" },
  { name: "Scottish Premiership", country: "Scotland", slug: "sco.1" },
  { name: "Czech First League", country: "Czech-Republic", slug: "cze.1" },
  { name: "Saudi Professional League", country: "Saudi-Arabia", slug: "ksa.1" },
  { name: "MLS", country: "USA", slug: "usa.1" },
  { name: "Mexican Liga MX", country: "Mexico", slug: "mex.1" },
  { name: "Brasileirão", country: "Brazil", slug: "bra.1" },
  { name: "Argentine Liga Profesional", country: "Argentina", slug: "arg.1" },
  { name: "Colombian Primera A", country: "Colombia", slug: "col.1" },
  { name: "Chilean Primera División", country: "Chile", slug: "chi.1" },
  { name: "Uruguayan Primera División", country: "Uruguay", slug: "uru.1" },
  { name: "Peruvian Liga 1", country: "Peru", slug: "per.1" },
  { name: "LigaPro Ecuador", country: "Ecuador", slug: "ecu.1" },
  { name: "Paraguayan Primera División", country: "Paraguay", slug: "par.1" },
  { name: "Bolivian Liga Profesional", country: "Bolivia", slug: "bol.1" },
  { name: "Venezuelan Primera División", country: "Venezuela", slug: "ven.1" },
  { name: "CONMEBOL Libertadores", country: "World", slug: "conmebol.libertadores" },
  { name: "CONMEBOL Sudamericana", country: "World", slug: "conmebol.sudamericana" },
  { name: "English FA Cup", country: "England", slug: "eng.fa" },
  { name: "English Carabao Cup", country: "England", slug: "eng.league_cup" },
  { name: "Copa del Rey", country: "Spain", slug: "esp.copa_del_rey" },
  { name: "Coppa Italia", country: "Italy", slug: "ita.coppa_italia" },
  { name: "DFB-Pokal", country: "Germany", slug: "ger.dfb_pokal" },
  { name: "Coupe de France", country: "France", slug: "fra.coupe_de_france" },
  { name: "KNVB Beker", country: "Netherlands", slug: "ned.cup" },
  { name: "Scottish Cup", country: "Scotland", slug: "sco.tennents" },
  { name: "Copa Argentina", country: "Argentina", slug: "arg.copa" },
  { name: "Copa Colombia", country: "Colombia", slug: "col.copa" },
];

// The eight leagues covered every week (headline sections, title race).
// Explicit list: LEAGUES order is display order, not featured order.
const FEATURED_SLUGS = [
  "uefa.champions",
  "eng.1",
  "esp.1",
  "ita.1",
  "fra.1",
  "ger.1",
  "sco.1",
  "cze.1",
];

// Competitions whose ESPN standings endpoint returned a real table on
// 2026-12-03 (featured leagues + the new league competitions + the two
// UEFA league-phase tables). The stats engine joins these to fixtures
// for position and goals; competitions not listed here (cups, Swiss
// Super League and Romanian Liga 1 — both returned an empty table) run
// on the form and season record ESPN puts on the scoreboard itself, and
// a match with neither gets no prediction.
const STANDINGS_SLUGS = [
  ...FEATURED_SLUGS,
  "uefa.europa",
  "uefa.europa.conf",
  "eng.2",
  "eng.3",
  "eng.4",
  "esp.2",
  "ita.2",
  "ger.2",
  "fra.2",
  "ned.1",
  "por.1",
  "tur.1",
  "bel.1",
  "aut.1",
  "gre.1",
  "den.1",
  "swe.1",
  "nor.1",
  "rus.1",
  "isr.1",
  "ksa.1",
  "usa.1",
  "mex.1",
];
const LIVE_STATUSES = new Set(["1H", "2H", "HT", "ET"]);
const FINAL_STATUSES = new Set(["FT", "AET", "PEN"]);

// How many of each day's strongest reads the computer logs as tracked
// tips at every refresh (the day's Tip of the Day is always logged on
// top of these). Keeps the record to the picks the page headlines.
const AUTO_TOP_PICKS_PER_DAY = 8;

/* ------------------------------------------------------------------ */
/* Shared shapes                                                       */
/* ------------------------------------------------------------------ */

export type Outcome = "home" | "draw" | "away";

export interface TeamStats {
  form: string | null; // e.g. "WWLWW" from ESPN, most recent last
  record: string | null; // season summary "5-3-4" (W-D-L)
  rank: number | null;
  played: number | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
}

export interface Prediction {
  homePct: number;
  drawPct: number;
  awayPct: number;
  pick: Outcome;
  pickTeam: string; // team name for home/away picks, "Draw" for a draw pick
  scoreHome: number;
  scoreAway: number;
  scorePct: number;
  confidence: "High" | "Medium" | "Low";
  reason: string;
  basis: string;
}

export interface BoardFixture {
  id: string;
  kickoff: string;
  statusShort: string;
  statusLong: string;
  elapsed: number | null;
  home: { name: string; logo: string | null };
  away: { name: string; logo: string | null };
  homeGoals: number | null;
  awayGoals: number | null;
  prediction: Prediction | null;
}

export interface BoardLeague {
  slug: string;
  name: string;
  country: string;
  logo: string | null;
  fixtures: BoardFixture[];
}

export interface StandingRow {
  rank: number;
  team: string;
  logo: string | null;
  played: number;
  points: number;
  goalDifference: number;
  form: string | null;
}

export interface SnapshotPayload {
  date: string; // London day this payload belongs to
  leagues: BoardLeague[];
  titleRace: StandingRow[];
}

// Internal fixture before prediction/reason assignment.
interface RawFixture extends BoardFixture {
  homeStats: TeamStats;
  awayStats: TeamStats;
  leagueSlug: string;
}

export interface AccaOut {
  id: number;
  day: string;
  combinedPct: number;
  status: "pending" | "win" | "lose";
  legs: Array<{
    id: number;
    fixtureId: string;
    leagueName: string;
    homeTeam: string;
    awayTeam: string;
    pickTeam: string;
    pct: number;
    kickoff: string;
    result: "pending" | "won" | "lost";
    actualHome: number | null;
    actualAway: number | null;
  }>;
}

export interface BoardResponse {
  serverNow: string;
  today: string;
  tomorrow: string;
  acca: {
    today: AccaOut | null;
    past: AccaOut[];
    record: { won: number; lost: number; pending: number };
  };
  feed: {
    source: "espn" | "cache";
    stale: boolean;
    fetchedAt: string | null;
    error: string | null;
    days: Array<{ date: string; leagues: BoardLeague[] }>;
    titleRace: StandingRow[];
  } | null;
  record: {
    total: number;
    landed: number;
    lost: number;
    voidCount: number;
    pending: number;
    hitRate: number | null;
    streak: number;
    tips: Array<{
      id: number;
      createdAt: string;
      fixtureId: string | null;
      source: "auto" | "manual";
      leagueName: string;
      homeTeam: string;
      awayTeam: string;
      pickLabel: string;
      status: "pending" | "landed" | "lost" | "void";
    }>;
  };
  game: {
    playerName: string;
    profile: {
      points: number;
      coins: number;
      settled: number;
      exacts: number;
      level: number;
      rating: number | null;
    };
    picks: Array<{
      id: number;
      fixtureId: string;
      leagueName: string;
      homeTeam: string;
      awayTeam: string;
      kickoff: string;
      callHome: number;
      callAway: number;
      modelHome: number;
      modelAway: number;
      status: "open" | "settled";
      points: number | null;
      coins: number | null;
      actualHome: number | null;
      actualAway: number | null;
    }>;
    leaderboard: Array<{
      name: string;
      points: number;
      coins: number;
      exacts: number;
      isModel: boolean;
      isYou: boolean;
    }>;
  };
}

export interface RefreshResult {
  ok: boolean;
  source: "espn" | "cache";
  fixtureCount: number;
  predictionCount: number;
  settledCount: number;
  autoLogged: number;
  tipsSettled: number;
  error: string | null;
  fetchedAt: string;
}

/* ------------------------------------------------------------------ */
/* Date helpers (Europe/London day bucketing)                          */
/* ------------------------------------------------------------------ */

const londonDayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function londonDayOf(d: Date): string {
  return londonDayFmt.format(d); // YYYY-MM-DD
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function compact(day: string): string {
  return day.replaceAll("-", "");
}

/* ------------------------------------------------------------------ */
/* ESPN fetching (plain browser fetch — no custom headers)             */
/* ------------------------------------------------------------------ */

type Json = Record<string, unknown>;

function asObj(v: unknown): Json {
  return typeof v === "object" && v !== null ? (v as Json) : {};
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asStr(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function asNum(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

async function fetchJson(url: string): Promise<Json> {
  // Deliberately no headers: a plain GET is a simple request, which ESPN
  // answers with Access-Control-Allow-Origin: *. Any custom header
  // (e.g. User-Agent) would trigger a preflight ESPN rejects with 403.
  const res = await fetch(url);
  if (!res.ok) throw new Error(`ESPN answered HTTP ${res.status}`);
  return asObj(await res.json());
}

function parseClock(displayClock: string | null): number | null {
  if (!displayClock) return null;
  const m = /^(\d+)'/.exec(displayClock.trim());
  return m?.[1] ? Number(m[1]) : null;
}

// Port of the scraper's map_status.
function mapStatus(status: Json): {
  statusShort: string;
  statusLong: string;
  elapsed: number | null;
} {
  const stype = asObj(status.type);
  const state = asStr(stype.state) ?? "";
  const detail = asStr(stype.detail) ?? "";
  const longName =
    asStr(stype.description) ?? asStr(stype.name) ?? "";
  const clock = asStr(status.displayClock);
  const minute = parseClock(clock);
  const low = detail.toLowerCase();

  if (state === "pre") return { statusShort: "NS", statusLong: longName || "Not Started", elapsed: null };
  if (state === "in") {
    if (low.includes("halftime") || low.includes("half-time") || clock?.trim() === "HT")
      return { statusShort: "HT", statusLong: "Halftime", elapsed: 45 };
    if (low.includes("extra time")) return { statusShort: "ET", statusLong: "Extra Time", elapsed: minute };
    if (minute !== null && minute > 45) return { statusShort: "2H", statusLong: "Second Half", elapsed: minute };
    return { statusShort: "1H", statusLong: "First Half", elapsed: minute };
  }
  if (state === "post") {
    if (low.includes("penalt")) return { statusShort: "PEN", statusLong: "Penalties", elapsed: minute };
    if (low.includes("extra time")) return { statusShort: "AET", statusLong: "After Extra Time", elapsed: minute };
    return { statusShort: "FT", statusLong: "Full Time", elapsed: minute };
  }
  if (low.includes("postpon")) return { statusShort: "PST", statusLong: "Postponed", elapsed: null };
  if (low.includes("cancel")) return { statusShort: "CANC", statusLong: "Cancelled", elapsed: null };
  if (low.includes("suspend")) return { statusShort: "SUSP", statusLong: "Suspended", elapsed: null };
  return { statusShort: "NS", statusLong: longName || state, elapsed: minute };
}

function shapeEvent(ev: Json, leagueSlug: string): RawFixture | null {
  const comp = asObj(asArr(ev.competitions)[0]);
  const status = mapStatus(asObj(comp.status));
  const sides: Record<string, { team: Json; form: string | null; record: string | null; score: number | null }> = {};
  for (const raw of asArr(comp.competitors)) {
    const c = asObj(raw);
    const side = asStr(c.homeAway);
    if (!side) continue;
    const records = asArr(c.records).map(asObj);
    const total =
      records.find((r) => asStr(r.type) === "total") ?? records[0];
    sides[side] = {
      team: asObj(c.team),
      form: asStr(c.form),
      record: total ? asStr(total.summary) : null,
      score: asNum(c.score),
    };
  }
  const home = sides.home;
  const away = sides.away;
  if (!home || !away) return null;
  const teamName = (t: Json) =>
    asStr(t.displayName) ?? asStr(t.shortDisplayName) ?? "Unknown team";
  const isPre = status.statusShort === "NS";
  return {
    id: String(ev.id ?? ""),
    kickoff: asStr(ev.date) ?? "",
    statusShort: status.statusShort,
    statusLong: status.statusLong,
    elapsed: status.elapsed,
    home: { name: teamName(home.team), logo: asStr(home.team.logo) },
    away: { name: teamName(away.team), logo: asStr(away.team.logo) },
    homeGoals: isPre ? null : home.score,
    awayGoals: isPre ? null : away.score,
    prediction: null,
    leagueSlug,
    homeStats: { form: home.form, record: home.record, rank: null, played: null, goalsFor: null, goalsAgainst: null },
    awayStats: { form: away.form, record: away.record, rank: null, played: null, goalsFor: null, goalsAgainst: null },
  };
}

interface LeagueTable {
  byTeam: Map<string, TeamStats & { points: number | null }>;
  avgGoals: number | null; // goals per team per game
  rows: StandingRow[];
}

async function fetchStandings(slug: string): Promise<LeagueTable | null> {
  try {
    const data = await fetchJson(
      `https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings`,
    );
    const byTeam = new Map<string, TeamStats & { points: number | null }>();
    const rows: StandingRow[] = [];
    let gfSum = 0;
    let playedSum = 0;
    for (const childRaw of asArr(data.children)) {
      const child = asObj(childRaw);
      const standings = asObj(child.standings);
      for (const entryRaw of asArr(standings.entries)) {
        const entry = asObj(entryRaw);
        const team = asObj(entry.team);
        const name = asStr(team.displayName) ?? asStr(team.shortDisplayName);
        if (!name) continue;
        const stats = new Map<string, number | null>();
        for (const sRaw of asArr(entry.stats)) {
          const s = asObj(sRaw);
          const n = asStr(s.name);
          if (n) stats.set(n, asNum(s.value));
        }
        const played = stats.get("gamesPlayed") ?? null;
        const gf = stats.get("pointsFor") ?? null;
        const ga = stats.get("pointsAgainst") ?? null;
        const rank = stats.get("rank") ?? null;
        const points = stats.get("points") ?? null;
        if (played !== null && gf !== null) {
          gfSum += gf;
          playedSum += played;
        }
        byTeam.set(name.toLowerCase(), {
          form: null,
          record: null,
          rank,
          played,
          goalsFor: gf,
          goalsAgainst: ga,
          points,
        });
        const logos = asArr(team.logos).map(asObj);
        const firstLogo = logos[0];
        rows.push({
          rank: rank ?? rows.length + 1,
          team: name,
          logo: asStr(team.logo) ?? (firstLogo ? asStr(firstLogo.href) : null),
          played: played ?? 0,
          points: points ?? 0,
          goalDifference: stats.get("pointDifferential") ?? ((gf ?? 0) - (ga ?? 0)),
          form: null,
        });
      }
    }
    if (byTeam.size === 0) return null;
    rows.sort((a, b) => a.rank - b.rank);
    return {
      byTeam,
      avgGoals: playedSum > 0 ? gfSum / playedSum : null,
      rows,
    };
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Stats engine                                                        */
/* ------------------------------------------------------------------ */

function formPoints(form: string | null): { ppg: number; played: number } | null {
  if (!form) return null;
  const letters = form.toUpperCase().replace(/[^WDL]/g, "");
  if (letters.length === 0) return null;
  let pts = 0;
  for (const ch of letters) pts += ch === "W" ? 3 : ch === "D" ? 1 : 0;
  return { ppg: pts / letters.length, played: letters.length };
}

function recordPoints(record: string | null): { ppg: number; played: number } | null {
  if (!record) return null;
  const m = /^(\d+)-(\d+)-(\d+)$/.exec(record.trim());
  if (!m) return null;
  const w = Number(m[1]);
  const d = Number(m[2]);
  const l = Number(m[3]);
  const played = w + d + l;
  if (played === 0) return null;
  return { ppg: (3 * w + d) / played, played };
}

function formText(form: string | null): string | null {
  if (!form) return null;
  const letters = form.toUpperCase().replace(/[^WDL]/g, "");
  if (!letters) return null;
  const w = [...letters].filter((c) => c === "W").length;
  const d = [...letters].filter((c) => c === "D").length;
  const l = letters.length - w - d;
  const bits: string[] = [];
  if (w) bits.push(`won ${w}`);
  if (d) bits.push(`drawn ${d}`);
  if (l) bits.push(`lost ${l}`);
  return `${bits.join(", ")} of their last ${letters.length}`;
}

function poisson(k: number, lambda: number): number {
  let fact = 1;
  for (let i = 2; i <= k; i++) fact *= i;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / fact;
}

const HOME_EDGE = 1.16;

function predict(
  fx: RawFixture,
  table: LeagueTable | null,
): Prediction | null {
  const h = fx.homeStats;
  const a = fx.awayStats;
  const hTable = table?.byTeam.get(fx.home.name.toLowerCase()) ?? null;
  const aTable = table?.byTeam.get(fx.away.name.toLowerCase()) ?? null;
  if (hTable) {
    h.rank = hTable.rank;
    h.played = hTable.played;
    h.goalsFor = hTable.goalsFor;
    h.goalsAgainst = hTable.goalsAgainst;
  }
  if (aTable) {
    a.rank = aTable.rank;
    a.played = aTable.played;
    a.goalsFor = aTable.goalsFor;
    a.goalsAgainst = aTable.goalsAgainst;
  }

  const hForm = formPoints(h.form);
  const aForm = formPoints(a.form);
  const hRec = recordPoints(h.record);
  const aRec = recordPoints(a.record);
  const haveTable = hTable !== null && aTable !== null;
  const haveFormOrRecord =
    (hForm !== null || hRec !== null) && (aForm !== null || aRec !== null);
  if (!haveTable && !haveFormOrRecord) return null;

  const basisBits: string[] = [];
  let avg = table?.avgGoals ?? null;
  if (avg === null || avg <= 0) avg = 1.35;

  // Attack / defence strength, 1.0 = league average.
  function strength(s: TeamStats, t: (TeamStats & { points: number | null }) | null) {
    if (
      t &&
      t.played !== null && t.played >= 3 &&
      t.goalsFor !== null && t.goalsAgainst !== null &&
      avg !== null && avg > 0
    ) {
      const shrink = Math.min(1, t.played / 8);
      const att = 1 + ((t.goalsFor / t.played) / avg - 1) * shrink;
      const def = 1 + ((t.goalsAgainst / t.played) / avg - 1) * shrink;
      return { att, def, fromTable: true };
    }
    const rp = recordPoints(s.record) ?? formPoints(s.form);
    if (rp) {
      const ratio = Math.max(0, Math.min(1, rp.ppg / 3));
      return { att: 0.78 + 0.44 * ratio, def: 1.22 - 0.44 * ratio, fromTable: false };
    }
    return { att: 1, def: 1, fromTable: false };
  }

  const hs = strength(h, hTable);
  const as = strength(a, aTable);
  if (hs.fromTable && as.fromTable) basisBits.push("league position and goals");
  const formFactor = (f: { ppg: number } | null) =>
    f ? 0.9 + 0.2 * (f.ppg / 3) : 1;
  if (hForm || aForm) basisBits.push("recent form");
  if (hRec || aRec) basisBits.push("season record");
  if (basisBits.length === 0) basisBits.push("team records");

  const base = avg ?? 1.35;
  const homeXg = Math.max(0.15, Math.min(4.2, base * hs.att * as.def * formFactor(hForm) * HOME_EDGE));
  const awayXg = Math.max(0.12, Math.min(3.8, (base * as.att * hs.def * formFactor(aForm)) / HOME_EDGE));

  const MAXG = 8;
  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let best = { h: 0, a: 0, p: -1 };
  for (let i = 0; i <= MAXG; i++) {
    for (let j = 0; j <= MAXG; j++) {
      const p = poisson(i, homeXg) * poisson(j, awayXg);
      if (i > j) pHome += p;
      else if (i === j) pDraw += p;
      else pAway += p;
      if (p > best.p) best = { h: i, a: j, p };
    }
  }
  const total = pHome + pDraw + pAway;
  if (total <= 0) return null;
  let homePct = Math.round((pHome / total) * 100);
  let drawPct = Math.round((pDraw / total) * 100);
  let awayPct = 100 - homePct - drawPct;
  if (awayPct < 0) {
    awayPct = 0;
    drawPct = 100 - homePct;
  }
  const pick: Outcome =
    homePct >= drawPct && homePct >= awayPct
      ? "home"
      : awayPct >= drawPct
        ? "away"
        : "draw";
  const topPct = Math.max(homePct, drawPct, awayPct);
  return {
    homePct,
    drawPct,
    awayPct,
    pick,
    pickTeam: pick === "home" ? fx.home.name : pick === "away" ? fx.away.name : "Draw",
    scoreHome: best.h,
    scoreAway: best.a,
    scorePct: Math.round(best.p * 100),
    confidence: topPct >= 55 ? "High" : topPct >= 45 ? "Medium" : "Low",
    reason: "",
    basis: basisBits.join(", "),
  };
}

export function pickLabel(p: Prediction): string {
  if (p.pick === "draw") return `Draw · ${p.drawPct}%`;
  const pct = p.pick === "home" ? p.homePct : p.awayPct;
  return `${p.pickTeam} win · ${pct}%`;
}

function templateReason(fx: RawFixture, p: Prediction): string {
  const hForm = formText(fx.homeStats.form);
  const aForm = formText(fx.awayStats.form);
  const bits: string[] = [];
  if (hForm) bits.push(`${fx.home.name} have ${hForm}`);
  if (aForm) bits.push(`${fx.away.name} have ${aForm}`);
  if (
    fx.homeStats.rank !== null &&
    fx.awayStats.rank !== null &&
    !fx.leagueSlug.startsWith("uefa.") &&
    !fx.leagueSlug.startsWith("conmebol.")
  ) {
    bits.push(
      `they sit ${ordinal(fx.homeStats.rank)} and ${ordinal(fx.awayStats.rank)} in the table`,
    );
  }
  const lead =
    p.pick === "draw"
      ? "the numbers point to a draw"
      : `the numbers lean towards ${p.pickTeam}`;
  if (bits.length === 0) {
    return `On the season numbers, ${lead}, with ${p.scoreHome}–${p.scoreAway} the single most likely score.`;
  }
  return `${bits.join(", while ")}. Add it together and ${lead}, with ${p.scoreHome}–${p.scoreAway} the single most likely score.`;
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? "th");
}

/* ------------------------------------------------------------------ */
/* Refresh: fetch, predict, reason, store, settle                      */
/* ------------------------------------------------------------------ */

interface FetchOutcome {
  fixtures: RawFixture[];
  leagueMeta: Map<string, { name: string; country: string; logo: string | null }>;
  failedLeagues: string[];
  anySuccess: boolean;
}

async function fetchScoreboards(days: string[]): Promise<FetchOutcome> {
  const fixtures: RawFixture[] = [];
  const leagueMeta = new Map<string, { name: string; country: string; logo: string | null }>();
  const failedLeagues: string[] = [];
  let anySuccess = false;

  const jobs: Array<Promise<void>> = [];
  for (const league of LEAGUES) {
    jobs.push(
      (async () => {
        let leagueOk = false;
        for (const day of days) {
          try {
            const data = await fetchJson(
              `${ESPN_BASE}/${league.slug}/scoreboard?dates=${compact(day)}`,
            );
            if (!("events" in data)) throw new Error("ESPN returned no events");
            leagueOk = true;
            anySuccess = true;
            const espnLeague = asObj(asArr(data.leagues)[0]);
            const logos = asArr(espnLeague.logos).map(asObj);
            const firstLogo = logos[0];
            const logo = firstLogo ? asStr(firstLogo.href) : null;
            const existing = leagueMeta.get(league.slug);
            leagueMeta.set(league.slug, {
              name: asStr(espnLeague.name) ?? existing?.name ?? league.name,
              country: league.country,
              logo: logo ?? existing?.logo ?? null,
            });
            for (const evRaw of asArr(data.events)) {
              const fx = shapeEvent(asObj(evRaw), league.slug);
              if (fx && fx.id) fixtures.push(fx);
            }
          } catch {
            // one date failing for a league is tolerated; the league is
            // only reported failed when every date fails
          }
        }
        if (!leagueOk) failedLeagues.push(league.name);
      })(),
    );
  }
  await Promise.all(jobs);
  // Dedupe fixtures that appear under two adjacent ESPN dates.
  const seen = new Map<string, RawFixture>();
  for (const fx of fixtures) {
    const key = `${fx.leagueSlug}:${fx.id}`;
    if (!seen.has(key)) seen.set(key, fx);
  }
  return { fixtures: [...seen.values()], leagueMeta, failedLeagues, anySuccess };
}

function scoreCall(
  callH: number,
  callA: number,
  actH: number,
  actA: number,
  modelPick: Outcome,
): number {
  const outcome: Outcome = callH > callA ? "home" : callH < callA ? "away" : "draw";
  const actual: Outcome = actH > actA ? "home" : actH < actA ? "away" : "draw";
  let pts = 0;
  if (callH === actH && callA === actA) pts = 5;
  else if (callH - callA === actH - actA) pts = 3;
  else if (outcome === actual) pts = 2;
  if (pts > 0 && outcome !== modelPick) pts *= 2; // backed against the model and landed
  return pts;
}

export async function refreshFeed(_args: {}): Promise<RefreshResult> {
  const store = loadStore();
  const now = new Date();
  const today = londonDayOf(now);
  const tomorrow = addDays(today, 1);
  const fetchDaySet = new Set([
    addDays(today, -1),
    today,
    tomorrow,
    addDays(today, 2),
  ]);
  // Also fetch the days of any still-pending accumulators, so their legs
  // can settle even after those days roll off the normal fetch window.
  const pendingAccas = store.accumulators.filter((a) => a.status === "pending");
  for (const acca of pendingAccas) fetchDaySet.add(acca.day);
  const fetchDays = [...fetchDaySet];

  // Standings for every competition ESPN serves a table for (engine
  // input + the Premier League title race), fetched in parallel.
  const tables = new Map<string, LeagueTable | null>();
  await Promise.all(
    STANDINGS_SLUGS.map(async (slug) => {
      tables.set(slug, await fetchStandings(slug));
    }),
  );

  const outcome = await fetchScoreboards(fetchDays);
  const fetchedAt = new Date().toISOString();

  if (!outcome.anySuccess || outcome.fixtures.length === 0) {
    const error =
      "ESPN did not answer, so the page is showing the last saved scores.";
    setMeta("lastError", error);
    setMeta("lastErrorAt", fetchedAt);
    const latest = store.snapshots.length > 0
      ? store.snapshots[store.snapshots.length - 1]
      : undefined;
    return {
      ok: false,
      source: "cache",
      fixtureCount: 0,
      predictionCount: 0,
      settledCount: 0,
      autoLogged: 0,
      tipsSettled: 0,
      error,
      fetchedAt: latest?.fetchedAt ?? fetchedAt,
    };
  }

  // Bucket fixtures into London days; keep a result map for settling.
  const byDay = new Map<string, RawFixture[]>();
  const resultById = new Map<string, RawFixture>();
  for (const fx of outcome.fixtures) {
    resultById.set(fx.id, fx);
    const day = londonDayOf(new Date(fx.kickoff));
    if (day !== today && day !== tomorrow) continue;
    const list = byDay.get(day) ?? [];
    list.push(fx);
    byDay.set(day, list);
  }

  // Title race: real Premier League table, form filled from the scoreboard.
  const plTable = tables.get("eng.1") ?? null;
  const formByTeam = new Map<string, string>();
  for (const fx of outcome.fixtures) {
    if (fx.homeStats.form) formByTeam.set(fx.home.name.toLowerCase(), fx.homeStats.form);
    if (fx.awayStats.form) formByTeam.set(fx.away.name.toLowerCase(), fx.awayStats.form);
  }
  const titleRace: StandingRow[] = (plTable?.rows ?? []).slice(0, 6).map((r) => ({
    ...r,
    form: formByTeam.get(r.team.toLowerCase()) ?? r.form,
  }));

  // Predictions for not-started fixtures.
  let predictionCount = 0;
  const predicted: Array<{ fx: RawFixture; pred: Prediction }> = [];
  for (const day of [today, tomorrow]) {
    for (const fx of byDay.get(day) ?? []) {
      if (fx.statusShort !== "NS") continue;
      const table = tables.get(fx.leagueSlug) ?? null;
      const pred = predict(fx, table);
      if (pred) {
        fx.prediction = pred;
        predictionCount++;
        predicted.push({ fx, pred });
      }
    }
  }

  // Reasons: the stats template only. There is no AI reason writer in
  // the public static build — no Muse inference channel, no local model.
  for (const { fx, pred } of predicted) {
    pred.reason = templateReason(fx, pred);
  }

  // Build and store day payloads.
  let fixtureCount = 0;
  for (const day of [today, tomorrow]) {
    const dayFixtures = byDay.get(day) ?? [];
    fixtureCount += dayFixtures.length;
    const leagues: BoardLeague[] = [];
    for (const league of LEAGUES) {
      const inLeague = dayFixtures
        .filter((f) => f.leagueSlug === league.slug)
        .sort((x, y) => {
          const lx = LIVE_STATUSES.has(x.statusShort) ? 0 : 1;
          const ly = LIVE_STATUSES.has(y.statusShort) ? 0 : 1;
          if (lx !== ly) return lx - ly;
          return x.kickoff.localeCompare(y.kickoff);
        });
      if (inLeague.length === 0) continue;
      const metaInfo = outcome.leagueMeta.get(league.slug);
      leagues.push({
        slug: league.slug,
        name: metaInfo?.name ?? league.name,
        country: league.country,
        logo: metaInfo?.logo ?? null,
        fixtures: inLeague.map((fx) => ({
          id: fx.id,
          kickoff: fx.kickoff,
          statusShort: fx.statusShort,
          statusLong: fx.statusLong,
          elapsed: fx.elapsed,
          home: fx.home,
          away: fx.away,
          homeGoals: fx.homeGoals,
          awayGoals: fx.awayGoals,
          prediction: fx.prediction,
        })),
      });
    }
    const payload: SnapshotPayload = {
      date: day,
      leagues,
      titleRace: day === today ? titleRace : [],
    };
    const existingIdx = store.snapshots.findIndex((s) => s.day === day);
    const row: SnapshotRow = {
      id: existingIdx >= 0 ? (store.snapshots[existingIdx]?.id ?? nextId()) : nextId(),
      day,
      payload,
      source: "espn",
      fetchedAt: now.toISOString(),
    };
    if (existingIdx >= 0) store.snapshots[existingIdx] = row;
    else store.snapshots.push(row);
  }
  saveStore();

  // Prune snapshots older than yesterday.
  store.snapshots = store.snapshots.filter((s) => s.day >= addDays(today, -1));
  saveStore();

  // Settle open game picks whose matches are now full time.
  let settledCount = 0;
  const openPicks = store.gamePicks.filter((p) => p.status === "open");
  for (const pick of openPicks) {
    const fx = resultById.get(pick.fixtureId);
    if (!fx || !FINAL_STATUSES.has(fx.statusShort)) continue;
    if (fx.homeGoals === null || fx.awayGoals === null) continue;
    const pts = scoreCall(pick.callHome, pick.callAway, fx.homeGoals, fx.awayGoals, pick.modelPick);
    const modelPts = scoreCall(pick.modelHome, pick.modelAway, fx.homeGoals, fx.awayGoals, pick.modelPick);
    pick.status = "settled";
    pick.points = pts;
    pick.coins = pts * 10;
    pick.modelPoints = modelPts;
    pick.actualHome = fx.homeGoals;
    pick.actualAway = fx.awayGoals;
    pick.settledAt = new Date().toISOString();
    settledCount++;
  }
  if (settledCount > 0) saveStore();

  // Acca of the Day: settle the legs of every still-pending accumulator
  // from the real full-time scores in this fetch. One lost leg loses the
  // whole acca at once; it is a win only when every leg has won.
  for (const acca of pendingAccas) {
    const legs = store.accumulatorLegs.filter((l) => l.accumulatorId === acca.id);
    const results: Array<"pending" | "won" | "lost"> = [];
    for (const leg of legs) {
      if (leg.result !== "pending") {
        results.push(leg.result);
        continue;
      }
      const fx = resultById.get(leg.fixtureId);
      if (
        !fx ||
        !FINAL_STATUSES.has(fx.statusShort) ||
        fx.homeGoals === null ||
        fx.awayGoals === null
      ) {
        results.push("pending");
        continue;
      }
      const won =
        leg.pickOutcome === "home"
          ? fx.homeGoals > fx.awayGoals
          : fx.awayGoals > fx.homeGoals;
      const result = won ? "won" : "lost";
      leg.result = result;
      leg.actualHome = fx.homeGoals;
      leg.actualAway = fx.awayGoals;
      results.push(result);
    }
    const status = results.includes("lost")
      ? "lose"
      : results.length > 0 && results.every((r) => r === "won")
        ? "win"
        : "pending";
    if (status !== "pending") {
      acca.status = status;
      acca.settledAt = new Date().toISOString();
    }
  }
  saveStore();

  // Build today's acca if this day does not have one yet: the engine's
  // highest-confidence win picks (home or away only — never a draw),
  // up to 4 legs, from today's not-started fixtures. The legs are locked
  // at build time and never rewritten by later refreshes.
  const existingToday = store.accumulators.find((a) => a.day === today);
  if (!existingToday) {
    const candidates: Array<{ fx: RawFixture; pred: Prediction; pct: number }> = [];
    for (const fx of byDay.get(today) ?? []) {
      if (fx.statusShort !== "NS" || !fx.prediction) continue;
      if (fx.prediction.pick !== "home" && fx.prediction.pick !== "away") continue;
      candidates.push({
        fx,
        pred: fx.prediction,
        pct: fx.prediction.pick === "home" ? fx.prediction.homePct : fx.prediction.awayPct,
      });
    }
    candidates.sort((x, y) => y.pct - x.pct || x.fx.kickoff.localeCompare(y.fx.kickoff));
    const chosen = candidates.slice(0, 4);
    if (chosen.length > 0) {
      const combinedPct =
        Math.round(chosen.reduce((acc, c) => acc * (c.pct / 100), 1) * 1000) / 10;
      const accaId = nextId();
      store.accumulators.push({
        id: accaId,
        createdAt: new Date().toISOString(),
        day: today,
        combinedPct,
        status: "pending",
        settledAt: null,
      });
      for (const c of chosen) {
        const leagueMetaInfo = outcome.leagueMeta.get(c.fx.leagueSlug);
        const leagueDef = LEAGUES.find((l) => l.slug === c.fx.leagueSlug);
        store.accumulatorLegs.push({
          id: nextId(),
          accumulatorId: accaId,
          fixtureId: c.fx.id,
          leagueName: leagueMetaInfo?.name ?? leagueDef?.name ?? c.fx.leagueSlug,
          homeTeam: c.fx.home.name,
          awayTeam: c.fx.away.name,
          pickTeam: c.pred.pickTeam,
          pickOutcome: c.pred.pick === "home" ? "home" : "away",
          pct: c.pct,
          kickoff: c.fx.kickoff,
          result: "pending",
          actualHome: null,
          actualAway: null,
        });
      }
      saveStore();
    }
  }

  // Settle every pending tip from the real full-time scores in this
  // fetch — the computer's own picks and any tip added by hand alike.
  // Landed when the picked outcome matches the real result, lost when
  // it does not, void when the match was postponed or cancelled. No
  // manual marking needed.
  let tipsSettled = 0;
  const pendingTips = store.tips.filter((t) => t.status === "pending");
  for (const tip of pendingTips) {
    if (!tip.fixtureId) continue;
    const fx = resultById.get(tip.fixtureId);
    if (!fx) continue;
    let status: "landed" | "lost" | "void" | null = null;
    if (fx.statusShort === "PST" || fx.statusShort === "CANC") {
      status = "void";
    } else if (
      FINAL_STATUSES.has(fx.statusShort) &&
      fx.homeGoals !== null &&
      fx.awayGoals !== null
    ) {
      const actual: Outcome =
        fx.homeGoals > fx.awayGoals
          ? "home"
          : fx.homeGoals < fx.awayGoals
            ? "away"
            : "draw";
      status = actual === tip.pickOutcome ? "landed" : "lost";
    }
    if (!status) continue;
    tip.status = status;
    tip.resultedAt = new Date().toISOString();
    tipsSettled++;
  }
  if (tipsSettled > 0) saveStore();

  // Log the computer's picks for today and tomorrow as the days' tips,
  // so the record builds itself with nobody picking or logging by hand:
  // each day's Tip of the Day (the strongest read, featured leagues
  // first — the same pick the page headlines) plus that day's strongest
  // reads overall, which are the top predictions the page shows. A
  // fixture already tracked — by the computer or by hand — is never
  // logged twice.
  let autoLogged = 0;
  const trackedIds = new Set(
    store.tips
      .map((r) => r.fixtureId)
      .filter((v): v is string => v !== null),
  );
  const pctOf = (p: Prediction) =>
    p.pick === "home" ? p.homePct : p.pick === "away" ? p.awayPct : p.drawPct;
  for (const day of [today, tomorrow]) {
    const dayPreds = predicted.filter(
      ({ fx }) => londonDayOf(new Date(fx.kickoff)) === day,
    );
    if (dayPreds.length === 0) continue;
    const chosen = new Map<string, { fx: RawFixture; pred: Prediction }>();
    for (const featuredOnly of [true, false]) {
      let best: { fx: RawFixture; pred: Prediction } | null = null;
      for (const item of dayPreds) {
        if (featuredOnly && !FEATURED_SLUGS.includes(item.fx.leagueSlug)) continue;
        if (!best || pctOf(item.pred) > pctOf(best.pred)) best = item;
      }
      if (best) {
        chosen.set(best.fx.id, best);
        break;
      }
    }
    const top = [...dayPreds]
      .sort((x, y) => pctOf(y.pred) - pctOf(x.pred))
      .slice(0, AUTO_TOP_PICKS_PER_DAY);
    for (const item of top) chosen.set(item.fx.id, item);
    for (const { fx, pred } of chosen.values()) {
      if (trackedIds.has(fx.id)) continue;
      trackedIds.add(fx.id);
      const leagueMetaInfo = outcome.leagueMeta.get(fx.leagueSlug);
      const leagueDef = LEAGUES.find((l) => l.slug === fx.leagueSlug);
      store.tips.push({
        id: nextId(),
        createdAt: new Date().toISOString(),
        fixtureId: fx.id,
        source: "auto",
        leagueName: leagueMetaInfo?.name ?? leagueDef?.name ?? fx.leagueSlug,
        homeTeam: fx.home.name,
        awayTeam: fx.away.name,
        pickLabel: pickLabel(pred),
        pickOutcome: pred.pick,
        status: "pending",
        resultedAt: null,
      });
      autoLogged++;
    }
  }
  if (autoLogged > 0) saveStore();

  const partialError =
    outcome.failedLeagues.length > 0
      ? `ESPN did not answer for: ${outcome.failedLeagues.join(", ")}. Everything else is fresh.`
      : null;
  if (partialError) {
    setMeta("lastError", partialError);
    setMeta("lastErrorAt", fetchedAt);
  } else {
    setMeta("lastError", "");
    setMeta("lastErrorAt", "");
  }
  setMeta("lastRefreshAt", fetchedAt);
  return {
    ok: true,
    source: "espn",
    fixtureCount,
    predictionCount,
    settledCount,
    autoLogged,
    tipsSettled,
    error: partialError,
    fetchedAt,
  };
}

/* ------------------------------------------------------------------ */
/* Board                                                               */
/* ------------------------------------------------------------------ */

function loadSnapshot(
  day: string,
): { payload: SnapshotPayload; source: string; fetchedAt: Date } | null {
  const store = loadStore();
  const rows = store.snapshots.filter((s) => s.day === day);
  const row = rows.length > 0 ? rows[rows.length - 1] : undefined;
  if (!row) return null;
  return {
    payload: row.payload,
    source: row.source,
    fetchedAt: new Date(row.fetchedAt),
  };
}

export function getBoard(_args: {}): BoardResponse {
  const store = loadStore();
  const now = new Date();
  const today = londonDayOf(now);
  const tomorrow = addDays(today, 1);

  const todaySnap = loadSnapshot(today);
  const tomorrowSnap = loadSnapshot(tomorrow);

  let feed: BoardResponse["feed"] = null;
  if (todaySnap || tomorrowSnap) {
    const snaps = [todaySnap, tomorrowSnap].filter(
      (s): s is NonNullable<typeof s> => s !== null,
    );
    const newest = snaps.sort((a, b) => b.fetchedAt.getTime() - a.fetchedAt.getTime())[0];
    const lastError = getMeta("lastError");
    const lastErrorAt = getMeta("lastErrorAt");
    const errorAfterFetch =
      lastError && lastErrorAt
        ? new Date(lastErrorAt).getTime() >= (newest?.fetchedAt.getTime() ?? 0)
        : false;
    const ageMs = newest ? now.getTime() - newest.fetchedAt.getTime() : 0;
    const stale = Boolean(errorAfterFetch) || ageMs > 12 * 3600 * 1000;
    const days: Array<{ date: string; leagues: BoardLeague[] }> = [];
    if (todaySnap) days.push({ date: today, leagues: todaySnap.payload.leagues });
    else days.push({ date: today, leagues: [] });
    if (tomorrowSnap) days.push({ date: tomorrow, leagues: tomorrowSnap.payload.leagues });
    else days.push({ date: tomorrow, leagues: [] });
    feed = {
      source: newest && newest.source === "espn" && !errorAfterFetch ? "espn" : "cache",
      stale,
      fetchedAt: newest?.fetchedAt.toISOString() ?? null,
      error: errorAfterFetch ? lastError : null,
      days,
      titleRace: todaySnap?.payload.titleRace ?? tomorrowSnap?.payload.titleRace ?? [],
    };
  }

  // Tip record — computed from the tracked tips: the computer's own
  // auto-logged picks plus any tip added by hand.
  const tipRows = [...store.tips].sort((a, b) => b.id - a.id).slice(0, 60);
  const landed = tipRows.filter((t) => t.status === "landed").length;
  const lost = tipRows.filter((t) => t.status === "lost").length;
  const voidCount = tipRows.filter((t) => t.status === "void").length;
  const pending = tipRows.filter((t) => t.status === "pending").length;
  const decided = tipRows
    .filter((t) => t.status === "landed" || t.status === "lost")
    .sort((a, b) => {
      const ta = new Date(a.resultedAt ?? a.createdAt).getTime();
      const tb = new Date(b.resultedAt ?? b.createdAt).getTime();
      return tb - ta;
    });
  let streak = 0;
  for (const t of decided) {
    if (t.status === "landed") streak++;
    else break;
  }
  const record: BoardResponse["record"] = {
    total: tipRows.length,
    landed,
    lost,
    voidCount,
    pending,
    hitRate: landed + lost > 0 ? Math.round((landed / (landed + lost)) * 100) : null,
    streak,
    tips: tipRows.map((t) => ({
      id: t.id,
      createdAt: t.createdAt,
      fixtureId: t.fixtureId,
      source: t.source,
      leagueName: t.leagueName,
      homeTeam: t.homeTeam,
      awayTeam: t.awayTeam,
      pickLabel: t.pickLabel,
      status: t.status,
    })),
  };

  // Game — computed only from picks actually played in this app.
  const pickRows = [...store.gamePicks].sort((a, b) => b.id - a.id).slice(0, 100);
  const settledPicks = pickRows.filter((p) => p.status === "settled");
  const points = settledPicks.reduce((s, p) => s + (p.points ?? 0), 0);
  const coins = settledPicks.reduce((s, p) => s + (p.coins ?? 0), 0);
  const exacts = settledPicks.filter(
    (p) => p.actualHome !== null && p.callHome === p.actualHome && p.callAway === p.actualAway,
  ).length;
  const modelPoints = settledPicks.reduce((s, p) => s + (p.modelPoints ?? 0), 0);
  const modelExacts = settledPicks.filter(
    (p) => p.actualHome !== null && p.modelHome === p.actualHome && p.modelAway === p.actualAway,
  ).length;
  const playerName = getMeta("playerName") ?? "Double D";
  const leaderboard: BoardResponse["game"]["leaderboard"] = [];
  if (settledPicks.length > 0) {
    leaderboard.push(
      { name: playerName, points, coins, exacts, isModel: false, isYou: true },
      {
        name: "DD Model",
        points: modelPoints,
        coins: modelPoints * 10,
        exacts: modelExacts,
        isModel: true,
        isYou: false,
      },
    );
    leaderboard.sort((a, b) => b.points - a.points);
  }
  const game: BoardResponse["game"] = {
    playerName,
    profile: {
      points,
      coins,
      settled: settledPicks.length,
      exacts,
      level: 1 + Math.floor(points / 30),
      rating:
        settledPicks.length === 0
          ? null
          : Math.max(35, Math.min(99, 35 + Math.round((64 * points) / (5 * settledPicks.length)))),
    },
    picks: pickRows.map((p) => ({
      id: p.id,
      fixtureId: p.fixtureId,
      leagueName: p.leagueName,
      homeTeam: p.homeTeam,
      awayTeam: p.awayTeam,
      kickoff: p.kickoff,
      callHome: p.callHome,
      callAway: p.callAway,
      modelHome: p.modelHome,
      modelAway: p.modelAway,
      status: p.status,
      points: p.points,
      coins: p.coins,
      actualHome: p.actualHome,
      actualAway: p.actualAway,
    })),
    leaderboard,
  };

  // Accumulators — today's Acca of the Day plus past ones with their
  // settled win/lose outcome, all read from the saved acca rows.
  const accaRows = [...store.accumulators].sort((a, b) => b.id - a.id).slice(0, 31);
  const legsByAcca = new Map<number, AccumulatorLegRow[]>();
  for (const leg of store.accumulatorLegs) {
    const list = legsByAcca.get(leg.accumulatorId) ?? [];
    list.push(leg);
    legsByAcca.set(leg.accumulatorId, list);
  }
  const toAccaOut = (row: AccumulatorRow): AccaOut => ({
    id: row.id,
    day: row.day,
    combinedPct: row.combinedPct,
    status: row.status,
    legs: (legsByAcca.get(row.id) ?? [])
      .slice()
      .sort((a, b) => a.kickoff.localeCompare(b.kickoff))
      .map((leg) => ({
        id: leg.id,
        fixtureId: leg.fixtureId,
        leagueName: leg.leagueName,
        homeTeam: leg.homeTeam,
        awayTeam: leg.awayTeam,
        pickTeam: leg.pickTeam,
        pct: leg.pct,
        kickoff: leg.kickoff,
        result: leg.result,
        actualHome: leg.actualHome,
        actualAway: leg.actualAway,
      })),
  });
  const todayAccaRow = accaRows.find((r) => r.day === today) ?? null;
  const acca: BoardResponse["acca"] = {
    today: todayAccaRow ? toAccaOut(todayAccaRow) : null,
    past: accaRows.filter((r) => r.id !== todayAccaRow?.id).map(toAccaOut),
    record: {
      won: accaRows.filter((r) => r.status === "win").length,
      lost: accaRows.filter((r) => r.status === "lose").length,
      pending: accaRows.filter((r) => r.status === "pending").length,
    },
  };

  return { serverNow: now.toISOString(), today, tomorrow, feed, record, game, acca };
}

function findBoardFixture(
  fixtureId: string,
): { league: BoardLeague; fixture: BoardFixture; day: string } | null {
  const now = new Date();
  const today = londonDayOf(now);
  for (const day of [today, addDays(today, 1)]) {
    const snap = loadSnapshot(day);
    if (!snap) continue;
    for (const league of snap.payload.leagues) {
      const fixture = league.fixtures.find((f) => f.id === fixtureId);
      if (fixture) return { league, fixture, day };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Public actions (same names/signatures the UI calls)                 */
/* ------------------------------------------------------------------ */

// Optional extra: adds the model's prediction for one fixture as a tip
// the visitor chose themselves (source manual). The computer already
// logs and settles its own picks automatically at every refresh, so
// this is never required; a hand-added tip settles automatically from
// the real full-time score too.
export function logTip(args: { fixtureId: string }): { id: number; alreadyLogged: boolean } {
  if (!args.fixtureId || args.fixtureId.length > 32) {
    throw new Error("That match is not on the board any more. Refresh and try again.");
  }
  const store = loadStore();
  const found = findBoardFixture(args.fixtureId);
  if (!found) throw new Error("That match is not on the board any more. Refresh and try again.");
  const { league, fixture } = found;
  if (!fixture.prediction) {
    throw new Error("The model has no read on this match, so there is no tip to log.");
  }
  const existing = store.tips.find(
    (t) => t.fixtureId === fixture.id && t.status === "pending",
  );
  if (existing) return { id: existing.id, alreadyLogged: true };
  const p = fixture.prediction;
  const pct = p.pick === "home" ? p.homePct : p.pick === "away" ? p.awayPct : p.drawPct;
  const label =
    p.pick === "draw" ? `Draw · ${pct}%` : `${p.pickTeam} win · ${pct}%`;
  const id = nextId();
  store.tips.push({
    id,
    createdAt: new Date().toISOString(),
    fixtureId: fixture.id,
    source: "manual",
    leagueName: league.name,
    homeTeam: fixture.home.name,
    awayTeam: fixture.away.name,
    pickLabel: label,
    pickOutcome: p.pick,
    status: "pending",
    resultedAt: null,
  });
  saveStore();
  return { id, alreadyLogged: false };
}

// Optional manual override: marks one tip as landed, lost, void, or
// back to pending. Tips normally settle themselves automatically from
// the real full-time scores at refresh, so this is only for correcting
// a result by hand.
export function setTipResult(args: {
  tipId: number;
  result: "landed" | "lost" | "void" | "pending";
}): { ok: true } {
  const store = loadStore();
  const tip = store.tips.find((t) => t.id === args.tipId);
  if (tip) {
    tip.status = args.result;
    tip.resultedAt = args.result === "pending" ? null : new Date().toISOString();
    saveStore();
  }
  return { ok: true };
}

export function deleteTip(args: { tipId: number }): { ok: true } {
  const store = loadStore();
  store.tips = store.tips.filter((t) => t.id !== args.tipId);
  saveStore();
  return { ok: true };
}

// Saves the visitor's exact-score call for an upcoming fixture in the
// beat-the-model game, replacing any open call already made on that match.
export function submitPick(args: {
  fixtureId: string;
  homeGoals: number;
  awayGoals: number;
}): { id: number } {
  if (!args.fixtureId || args.fixtureId.length > 32) {
    throw new Error("That match is not on the board any more. Refresh and try again.");
  }
  if (
    !Number.isInteger(args.homeGoals) || args.homeGoals < 0 || args.homeGoals > 15 ||
    !Number.isInteger(args.awayGoals) || args.awayGoals < 0 || args.awayGoals > 15
  ) {
    throw new Error("That call did not save. Try again.");
  }
  const store = loadStore();
  const found = findBoardFixture(args.fixtureId);
  if (!found) throw new Error("That match is not on the board any more. Refresh and try again.");
  const { league, fixture, day } = found;
  if (fixture.statusShort !== "NS") {
    throw new Error("That match has already kicked off, so calls are closed.");
  }
  if (new Date(fixture.kickoff).getTime() <= Date.now()) {
    throw new Error("That match has already kicked off, so calls are closed.");
  }
  if (!fixture.prediction) {
    throw new Error("The model has no call on this match yet, so the game cannot score it.");
  }
  const p = fixture.prediction;
  const existing = store.gamePicks.find(
    (g) => g.fixtureId === fixture.id && g.status === "open",
  );
  if (existing) {
    existing.callHome = args.homeGoals;
    existing.callAway = args.awayGoals;
    saveStore();
    return { id: existing.id };
  }
  const id = nextId();
  store.gamePicks.push({
    id,
    createdAt: new Date().toISOString(),
    fixtureId: fixture.id,
    leagueSlug: league.slug,
    leagueName: league.name,
    homeTeam: fixture.home.name,
    awayTeam: fixture.away.name,
    kickoff: fixture.kickoff,
    londonDay: day,
    callHome: args.homeGoals,
    callAway: args.awayGoals,
    modelHome: p.scoreHome,
    modelAway: p.scoreAway,
    modelPick: p.pick,
    status: "open",
    points: null,
    coins: null,
    modelPoints: null,
    actualHome: null,
    actualAway: null,
    settledAt: null,
  });
  saveStore();
  return { id };
}

export function deletePick(args: { pickId: number }): { ok: true } {
  const store = loadStore();
  store.gamePicks = store.gamePicks.filter(
    (p) => !(p.id === args.pickId && p.status === "open"),
  );
  saveStore();
  return { ok: true };
}

// Sets the name shown on the visitor's player card and leaderboard row
// in the prediction game.
export function savePlayerName(args: { name: string }): { ok: true } {
  const name = args.name.trim();
  if (!name || name.length > 24) {
    throw new Error("Your card needs a name — type one first.");
  }
  setMeta("playerName", name);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Headline pick (mirrors the Tip of the Day rule in App.tsx)          */
/* ------------------------------------------------------------------ */

export interface HeadlinePick {
  league: BoardLeague;
  fixture: BoardFixture;
  dayLabel: string;
}

export function headlinePick(board: BoardResponse): HeadlinePick | null {
  const days = board.feed?.days ?? [];
  const pctOf = (p: Prediction) =>
    p.pick === "home" ? p.homePct : p.pick === "away" ? p.awayPct : p.drawPct;
  // Featured leagues first: the Tip of the Day comes from the eight
  // leagues covered every week whenever one of them has a read.
  for (const featuredOnly of [true, false]) {
    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      if (!day) continue;
      let best: HeadlinePick | null = null;
      for (const league of day.leagues) {
        if (featuredOnly && !FEATURED_SLUGS.includes(league.slug)) continue;
        for (const fixture of league.fixtures) {
          if (!fixture.prediction || fixture.statusShort !== "NS") continue;
          if (!best || pctOf(fixture.prediction) > pctOf(best.fixture.prediction as Prediction)) {
            best = { league, fixture, dayLabel: d === 0 ? "Today" : "Tomorrow" };
          }
        }
      }
      if (best) return best;
    }
  }
  return null;
}
