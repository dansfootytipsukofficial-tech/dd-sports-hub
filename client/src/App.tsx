import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import stadiumHero from "./assets/stadium-hero.jpg";
import ddLogo from "./assets/dd-sports-hub-logo.webp";

type FixturesResponse = ApiResponse<typeof api, "getFixtures">;
type League = FixturesResponse["leagues"][number];
type Fixture = League["fixtures"][number];

const LIVE_STATUSES = new Set(["1H", "2H", "HT", "ET", "BT", "P", "LIVE", "INT"]);
const FINISHED_STATUSES = new Set(["FT", "AET", "PEN"]);
function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function shiftDate(key: string, days: number): string {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + days);
  return dateKey(d);
}

function dayLabel(key: string): string {
  const today = dateKey(new Date());
  if (key === today) return "Today";
  if (key === shiftDate(today, -1)) return "Yesterday";
  if (key === shiftDate(today, 1)) return "Tomorrow";
  return new Date(`${key}T12:00:00`).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function kickoffTime(iso: string): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function TeamBadge({ logo, name }: { logo: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (!logo || broken) {
    return (
      <span
        aria-hidden
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] font-display text-[10px] font-bold text-[var(--accent-soft)]"
      >
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={logo}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className="h-7 w-7 shrink-0 object-contain"
    />
  );
}

function StatusCell({ fixture }: { fixture: Fixture }) {
  if (LIVE_STATUSES.has(fixture.statusShort)) {
    const label =
      fixture.statusShort === "HT"
        ? "HT"
        : fixture.elapsed != null
          ? `${fixture.elapsed}'`
          : "LIVE";
    return (
      <span className="flex items-center gap-1 font-display text-sm font-bold text-[var(--live)]">
        <span className="live-dot inline-block h-1.5 w-1.5 rounded-full bg-[var(--live-dot)]" />
        {label}
      </span>
    );
  }
  if (FINISHED_STATUSES.has(fixture.statusShort)) {
    return (
      <span className="font-display text-xs font-bold tracking-wide text-[var(--dim)]">
        FT
      </span>
    );
  }
  if (fixture.statusShort === "NS" || fixture.statusShort === "TBD") {
    return (
      <span className="font-display text-sm font-semibold text-[var(--text)]">
        {kickoffTime(fixture.kickoff)}
      </span>
    );
  }
  return (
    <span className="font-display text-xs font-bold text-[var(--dim)]">
      {fixture.statusShort}
    </span>
  );
}

function FixtureRow({ fixture }: { fixture: Fixture }) {
  const [open, setOpen] = useState(false);
  const live = LIVE_STATUSES.has(fixture.statusShort);
  const started =
    live || FINISHED_STATUSES.has(fixture.statusShort);
  const hasEvents = fixture.events.length > 0;
  const score = (v: number | null) => (started ? (v ?? 0) : "–");

  return (
    <div className="border-b border-white/10 last:border-b-0">
      <button
        type="button"
        aria-label={`${fixture.home.name} versus ${fixture.away.name}${hasEvents ? ", show match events" : ""}`}
        aria-expanded={hasEvents ? open : undefined}
        onClick={() => hasEvents && setOpen((v) => !v)}
        className="grid w-full grid-cols-[52px_1fr_auto] items-center gap-2 px-3 py-2.5 text-left"
      >
        <StatusCell fixture={fixture} />
        <span className="min-w-0 space-y-1.5">
          <span className="flex items-center gap-2">
            <TeamBadge logo={fixture.home.logo} name={fixture.home.name} />
            <span
              className={`truncate text-sm ${live || started ? "font-semibold" : ""}`}
            >
              {fixture.home.name}
            </span>
          </span>
          <span className="flex items-center gap-2">
            <TeamBadge logo={fixture.away.logo} name={fixture.away.name} />
            <span
              className={`truncate text-sm ${live || started ? "font-semibold" : ""}`}
            >
              {fixture.away.name}
            </span>
          </span>
        </span>
        <span className="space-y-1.5 text-right">
          <span
            className={`block font-display text-base font-bold leading-7 ${live ? "text-[var(--live)]" : ""}`}
          >
            {score(fixture.homeGoals)}
          </span>
          <span
            className={`block font-display text-base font-bold leading-7 ${live ? "text-[var(--live)]" : ""}`}
          >
            {score(fixture.awayGoals)}
          </span>
        </span>
      </button>
      {open && hasEvents && (
        <ul className="space-y-1 px-3 pb-3 pl-[64px] text-xs text-[var(--dim)]">
          {fixture.events.map((e, i) => (
            <li key={i}>
              <span className="font-semibold text-[var(--text)]">
                {e.minute}
                {e.extra ? `+${e.extra}` : ""}&prime;
              </span>{" "}
              {e.type === "Goal"
                ? `Goal — ${e.player} (${e.teamName})`
                : `${e.detail || e.type} — ${e.player} (${e.teamName})`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TickerBadge({ logo, name }: { logo: string | null; name: string }) {
  const [broken, setBroken] = useState(false);
  if (!logo || broken) {
    return (
      <span
        aria-hidden
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/15 font-display text-[8px] font-bold text-white"
      >
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={logo}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className="h-5 w-5 shrink-0 object-contain"
    />
  );
}

function tickerStatus(fixture: Fixture): string {
  if (LIVE_STATUSES.has(fixture.statusShort)) {
    return fixture.statusShort === "HT"
      ? "HT"
      : fixture.elapsed != null
        ? `${fixture.elapsed}'`
        : "LIVE";
  }
  if (FINISHED_STATUSES.has(fixture.statusShort)) return "FT";
  return kickoffTime(fixture.kickoff);
}

function TickerItem({
  fixture,
  ariaHidden,
}: {
  fixture: Fixture;
  ariaHidden?: boolean;
}) {
  const live = LIVE_STATUSES.has(fixture.statusShort);
  const started = live || FINISHED_STATUSES.has(fixture.statusShort);
  return (
    <span
      aria-hidden={ariaHidden || undefined}
      className="flex shrink-0 items-center gap-2 whitespace-nowrap pr-10 text-[13px]"
    >
      <span
        className={`font-display text-xs font-black ${live ? "text-[#4ade80]" : "text-[#fca5a5]"}`}
      >
        {tickerStatus(fixture)}
      </span>
      <TickerBadge logo={fixture.home.logo} name={fixture.home.name} />
      <span className="font-semibold text-white">{fixture.home.name}</span>
      <span className="font-display font-black text-white">
        {started ? `${fixture.homeGoals ?? 0}–${fixture.awayGoals ?? 0}` : "v"}
      </span>
      <span className="font-semibold text-white">{fixture.away.name}</span>
      <TickerBadge logo={fixture.away.logo} name={fixture.away.name} />
    </span>
  );
}

function LiveTicker({ fixtures }: { fixtures: Fixture[] }) {
  if (fixtures.length === 0) return null;
  const duration = Math.max(24, fixtures.length * 5);
  return (
    <div
      aria-label="Live scores ticker"
      className="flex items-stretch bg-[#991b1b]"
    >
      <span className="z-10 flex shrink-0 items-center gap-1.5 bg-[#7f1d1d] px-3 py-2 font-display text-xs font-black tracking-widest text-white">
        <span className="live-dot inline-block h-2 w-2 rounded-full bg-[var(--live-dot)]" />
        LIVE
      </span>
      <div className="ticker-mask relative flex-1 overflow-hidden">
        <div
          className="ticker-track flex w-max items-center py-2"
          style={{ animationDuration: `${duration}s` }}
        >
          {fixtures.map((f) => (
            <TickerItem key={`a-${f.id}`} fixture={f} />
          ))}
          {fixtures.map((f) => (
            <TickerItem key={`b-${f.id}`} fixture={f} ariaHidden />
          ))}
        </div>
      </div>
    </div>
  );
}

function LeagueSection({ league }: { league: League }) {
  return (
    <section aria-label={league.name} className="mt-4">
      <header className="flex items-center gap-2 px-1 pb-2">
        {league.logo && (
          <img src={league.logo} alt="" className="h-6 w-6 object-contain" />
        )}
        <h2 className="font-display text-base font-bold tracking-tight">
          {league.name}
        </h2>
        {league.country && (
          <span className="text-xs text-[var(--dim)]">{league.country}</span>
        )}
      </header>
      <div className="overflow-hidden rounded-[var(--radius)] bg-gradient-to-b from-[var(--card)] to-[var(--card-2)] shadow-[0_10px_30px_rgba(10,4,40,0.45)] ring-1 ring-[var(--card-border)]">
        {league.fixtures.map((f) => (
          <FixtureRow key={f.id} fixture={f} />
        ))}
      </div>
    </section>
  );
}

export function App() {
  const today = useMemo(() => dateKey(new Date()), []);
  const [date, setDate] = useState(today);
  const [liveOnly, setLiveOnly] = useState(false);
  const [search, setSearch] = useState("");

  const query = useQuery({
    queryKey: ["fixtures", date],
    queryFn: () => api.getFixtures({ date, force: false }),
    refetchInterval: 60_000,
  });

  const data = query.data;
  const q = search.trim().toLowerCase();
  const leagues = useMemo(() => {
    if (!data) return [];
    return data.leagues
      .map((league) => ({
        ...league,
        fixtures: league.fixtures.filter((f) => {
          if (liveOnly && !LIVE_STATUSES.has(f.statusShort)) return false;
          if (
            q &&
            !`${f.home.name} ${f.away.name} ${league.name}`
              .toLowerCase()
              .includes(q)
          )
            return false;
          return true;
        }),
      }))
      .filter((league) => league.fixtures.length > 0);
  }, [data, liveOnly, q]);

  const totalMatches = data?.leagues.reduce(
    (n, l) => n + l.fixtures.length,
    0,
  );

  const tickerFixtures = useMemo(() => {
    if (!data) return [];
    const live = data.leagues.flatMap((l) =>
      l.fixtures.filter((f) => LIVE_STATUSES.has(f.statusShort)),
    );
    if (live.length > 0) return live;
    return data.leagues
      .flatMap((l) => l.fixtures)
      .filter((f) => !FINISHED_STATUSES.has(f.statusShort))
      .slice(0, 12);
  }, [data]);

  const leagueLogos = useMemo(() => {
    if (!data) return [];
    const seen = new Set<number>();
    const out: { leagueId: number; name: string; logo: string }[] = [];
    for (const l of data.leagues) {
      if (l.logo && !seen.has(l.leagueId)) {
        seen.add(l.leagueId);
        out.push({ leagueId: l.leagueId, name: l.name, logo: l.logo });
      }
    }
    return out.slice(0, 10);
  }, [data]);

  return (
    <div className="min-h-screen text-[var(--text)]">
      <header className="relative overflow-hidden bg-[#05080f]">
        <img
          src={stadiumHero}
          alt=""
          aria-hidden
          className="absolute inset-0 h-full w-full scale-[1.06] object-cover brightness-[1.07] contrast-[1.12] saturate-[1.35]"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-b from-black/50 via-black/10 to-black/75"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(90%_120%_at_50%_0%,rgba(255,255,255,0.22)_0%,transparent_55%)]"
        />
        <div
          aria-hidden
          className="absolute inset-0 shadow-[inset_0_-40px_60px_-30px_rgba(0,0,0,0.85),inset_0_24px_40px_-24px_rgba(255,255,255,0.25)]"
        />
        <div className="relative mx-auto max-w-3xl px-4 pb-5 pt-safe">
          <div className="flex items-center gap-3 pt-4">
            <img
              src={ddLogo}
              alt="DD Sports Hub logo"
              className="h-20 w-20 shrink-0 rounded-full object-cover shadow-[0_10px_26px_rgba(0,0,0,0.6)]"
            />
            <div className="min-w-0 flex-1">
              <h1 className="font-display text-[26px] font-black leading-tight tracking-tight text-white [text-shadow:0_2px_14px_rgba(0,0,0,0.85)]">
                DD Sports Hub
              </h1>
              <p className="text-xs font-medium text-white/85">
                {data
                  ? `${totalMatches ?? 0} matches · ${dayLabel(date)}`
                  : "Live football scores"}
              </p>
            </div>
            {data && data.liveCount > 0 && (
              <span className="flex items-center gap-1.5 rounded-full bg-[#ef4444]/20 px-3 py-1.5 font-display text-sm font-bold text-[#fca5a5] ring-1 ring-[#ef4444]/40 backdrop-blur-sm">
                <span className="live-dot inline-block h-2 w-2 rounded-full bg-[var(--live-dot)]" />
                {data.liveCount} LIVE
              </span>
            )}
            <button
              type="button"
              aria-label="Refresh scores"
              onClick={() => query.refetch()}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/30 backdrop-blur-sm"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={query.isFetching ? "animate-spin" : ""}
                aria-hidden
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            </button>
          </div>
          {leagueLogos.length > 0 && (
            <ul
              aria-label="Leagues in today's scores"
              className="mt-4 flex flex-wrap items-center gap-2"
            >
              {leagueLogos.map((l) => (
                <li
                  key={l.leagueId}
                  title={l.name}
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white/92 shadow-[0_4px_14px_rgba(10,4,40,0.45)] ring-1 ring-white/60"
                >
                  <img
                    src={l.logo}
                    alt={l.name}
                    loading="lazy"
                    className="h-7 w-7 object-contain"
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="relative">
          <LiveTicker fixtures={tickerFixtures} />
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 pb-10">
        <nav
          aria-label="Choose day"
          className="mt-4 flex items-center gap-2"
        >
          {[-1, 0, 1].map((offset) => {
            const key = shiftDate(today, offset);
            const active = date === key;
            return (
              <button
                key={offset}
                type="button"
                aria-label={`Show matches for ${dayLabel(key)}`}
                aria-pressed={active}
                onClick={() => setDate(key)}
                className={`flex-1 rounded-full px-3 py-2 font-display text-sm font-bold ${
                  active
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--surface)] text-[var(--dim)] ring-1 ring-[var(--border)]"
                }`}
              >
                {dayLabel(key)}
              </button>
            );
          })}
          <button
            type="button"
            aria-label="Next day"
            onClick={() => setDate((d) => shiftDate(d, 1))}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] ring-1 ring-[var(--border)]"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="m9 5 7 7-7 7" />
            </svg>
          </button>
        </nav>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            aria-label="Show live matches only"
            aria-pressed={liveOnly}
            onClick={() => setLiveOnly((v) => !v)}
            className={`flex items-center gap-1.5 rounded-full px-4 py-2 font-display text-sm font-bold ${
              liveOnly
                ? "bg-[#ef4444] text-white"
                : "bg-[var(--surface)] text-[var(--dim)] ring-1 ring-[var(--border)]"
            }`}
          >
            <span className="live-dot inline-block h-2 w-2 rounded-full bg-current" />
            Live only
          </button>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Search teams or leagues</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team or league"
              className="w-full rounded-full bg-[var(--surface)] px-4 py-2 text-sm text-[var(--text)] ring-1 ring-[var(--border)] placeholder:text-[var(--dim)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
          </label>
        </div>
      </main>

      <section aria-label="Scores" className="purple-stage mt-4 pb-10">
        <div className="mx-auto max-w-3xl px-4">
        {query.isPending && (
          <div className="mt-10 text-center" role="status">
            <p className="font-display text-base font-bold">Loading live scores…</p>
            <p className="mt-1 text-sm text-[var(--dim)]">Fetching the latest fixtures.</p>
          </div>
        )}

        {query.isError && (
          <div className="mt-10 text-center">
            <p className="font-display text-base font-bold">Couldn’t load scores</p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              Check your connection and try again.
            </p>
            <button
              type="button"
              aria-label="Retry loading scores"
              onClick={() => query.refetch()}
              className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-display text-sm font-bold text-white"
            >
              Retry
            </button>
          </div>
        )}

        {data?.error && (
          <div className="mt-10 text-center">
            <p className="font-display text-base font-bold">Scores unavailable</p>
            <p className="mt-1 text-sm text-[var(--dim)]">{data.error}</p>
            <button
              type="button"
              aria-label="Retry loading scores"
              onClick={() => query.refetch()}
              className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-display text-sm font-bold text-white"
            >
              Retry
            </button>
          </div>
        )}

        {data && !data.error && leagues.length === 0 && (
          <div className="mt-10 text-center">
            <p className="font-display text-base font-bold">
              {liveOnly
                ? "No live matches right now"
                : q
                  ? "No matches found"
                  : "No matches on this day"}
            </p>
            <p className="mt-1 text-sm text-[var(--dim)]">
              {liveOnly
                ? "Switch back to all matches to see the full schedule."
                : "Try another day or clear your search."}
            </p>
          </div>
        )}

        {leagues.map((league) => (
          <LeagueSection key={league.leagueId} league={league} />
        ))}

        {data && !data.error && (
          <footer className="mt-8 text-center text-xs text-[var(--dim)]">
            Updated{" "}
            {new Date(data.asOf).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
            })}{" "}
            · refreshes every minute
          </footer>
        )}
        </div>
      </section>
    </div>
  );
}
