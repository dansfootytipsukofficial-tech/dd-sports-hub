import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import boardStadium from "./assets/board-stadium.jpg";
import ddLogo from "./assets/dd-sports-hub-logo.webp";
import badgeArsenal from "./assets/badges/arsenal.png";
import badgeManCity from "./assets/badges/man-city.png";
import badgeLiverpool from "./assets/badges/liverpool.png";
import badgeChelsea from "./assets/badges/chelsea.png";
import badgeBarcelona from "./assets/badges/barcelona.png";
import badgeRealMadrid from "./assets/badges/real-madrid.png";
import badgeAtleticoMadrid from "./assets/badges/atletico-madrid.png";
import badgeBayernMunich from "./assets/badges/bayern-munich.png";
import badgePsg from "./assets/badges/psg.png";
import badgeInter from "./assets/badges/inter.png";
import badgeNapoli from "./assets/badges/napoli.png";
import badgeDortmund from "./assets/badges/dortmund.png";

// Crest tiles on the top board, copied from the first design
// (live-scores-football): the same twelve club badges in the same order.
const HERO_BADGES = [
  badgeArsenal,
  badgeManCity,
  badgeLiverpool,
  badgeChelsea,
  badgeBarcelona,
  badgeRealMadrid,
  badgeAtleticoMadrid,
  badgeBayernMunich,
  badgePsg,
  badgeInter,
  badgeNapoli,
  badgeDortmund,
];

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

function fmtHMS(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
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

  // Ticking clock for the board's match-clock line (ported from the first
  // design): re-render once a second so the live minute / kickoff
  // countdown moves in real time between the minute-by-minute polls.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const totalGoals = useMemo(() => {
    if (!data) return 0;
    let g = 0;
    for (const l of data.leagues) {
      for (const f of l.fixtures) {
        g += (f.homeGoals ?? 0) + (f.awayGoals ?? 0);
      }
    }
    return g;
  }, [data]);

  const matchClock = useMemo(() => {
    if (!data) return { live: false, text: "Loading scores…" };
    // Top live match: first league in board order with a live match,
    // latest minute within that league (same rule as the first design).
    let topLive: Fixture | null = null;
    for (const l of data.leagues) {
      const liveInLeague = l.fixtures.filter((f) =>
        LIVE_STATUSES.has(f.statusShort),
      );
      if (liveInLeague.length > 0) {
        topLive = liveInLeague.reduce((a, b) =>
          (b.elapsed ?? 0) > (a.elapsed ?? 0) ? b : a,
        );
        break;
      }
    }
    if (topLive) {
      const scoreLine = `${topLive.home.name} ${topLive.homeGoals ?? 0}–${topLive.awayGoals ?? 0} ${topLive.away.name}`;
      const extra = data.liveCount > 1 ? ` · ${data.liveCount} live now` : "";
      if (topLive.statusShort === "HT") {
        return { live: true, text: `Half time · ${scoreLine}${extra}` };
      }
      // Count the minute up from the feed's fetch time, like the first
      // design — only for a fresh live fetch, never for a saved snapshot.
      const sinceSec =
        data.source === "api-football"
          ? Math.max(
              0,
              Math.floor((nowMs - new Date(data.asOf).getTime()) / 1000),
            )
          : 0;
      if (sinceSec > 0 && sinceSec < 300 && topLive.elapsed != null) {
        const totalSec = topLive.elapsed * 60 + sinceSec;
        const clock = `${Math.floor(totalSec / 60)}:${String(totalSec % 60).padStart(2, "0")}`;
        return { live: true, text: `Live ${clock} · ${scoreLine}${extra}` };
      }
      const label =
        topLive.elapsed != null ? `Live ${topLive.elapsed}'` : "Live";
      return { live: true, text: `${label} · ${scoreLine}${extra}` };
    }
    const next = data.leagues
      .flatMap((l) => l.fixtures)
      .filter(
        (f) =>
          (f.statusShort === "NS" || f.statusShort === "TBD") && f.kickoff,
      )
      .map((f) => ({ f, ko: new Date(f.kickoff).getTime() }))
      .filter((x) => !Number.isNaN(x.ko) && x.ko > nowMs - 30_000)
      .sort((a, b) => a.ko - b.ko)[0];
    if (next) {
      const diff = next.ko - nowMs;
      return {
        live: false,
        text:
          diff > 0
            ? `Next kickoff in ${fmtHMS(diff)} · ${next.f.home.name} v ${next.f.away.name} · ${kickoffTime(next.f.kickoff)}`
            : `Kicking off now · ${next.f.home.name} v ${next.f.away.name}`,
      };
    }
    return { live: false, text: "No matches live right now" };
  }, [data, nowMs]);

  return (
    <div className="min-h-screen text-[var(--text)]">
      {/* Top board copied from the first design (live-scores-football):
          its stadium backdrop and treatment, giant condensed title,
          stat chips, match-clock line, source tag and crest tiles.
          Number two's big round logo stays in the brand slot, and the
          red scores ticker stays as the strip along the board's foot,
          above the board's gold bottom border. */}
      <header className="relative isolate overflow-hidden border-b-[3px] border-[#d9a40a] bg-[#05030d] text-white shadow-[0_30px_60px_-20px_rgba(2,4,20,0.7),inset_0_-80px_90px_-40px_rgba(0,0,0,0.75)]">
        <div
          aria-hidden
          className="board-bg absolute -inset-[6%] -z-[2]"
          style={{
            backgroundImage: `url(${boardStadium})`,
            backgroundSize: "cover",
            backgroundPosition: "center 58%",
          }}
        />
        <div
          aria-hidden
          className="absolute inset-0 -z-[2]"
          style={{
            background:
              "linear-gradient(180deg, rgba(5,3,18,0.50) 0%, rgba(5,3,18,0.22) 38%, rgba(4,2,14,0.92) 100%), radial-gradient(720px 300px at 88% -40px, rgba(255,40,130,0.34), transparent 62%), radial-gradient(640px 300px at 6% -30px, rgba(45,91,255,0.38), transparent 62%), radial-gradient(520px 240px at 50% 115%, rgba(0,190,80,0.28), transparent 65%)",
          }}
        />
        <div aria-hidden className="board-sweep absolute inset-0 -z-[1]" />
        <div aria-hidden className="pitch-lines" />
        <span
          aria-hidden
          className="cup-float pointer-events-none absolute right-3 top-4 text-[52px] leading-none opacity-95 sm:right-4 sm:top-4 sm:text-[88px]"
        >
          🏆
        </span>
        <div className="relative mx-auto max-w-3xl px-4 pb-6 pt-safe">
          <div className="flex items-center gap-3 pt-8 sm:gap-[18px] sm:pt-10">
            <img
              src={ddLogo}
              alt="DD Sports Hub logo"
              className="h-20 w-20 shrink-0 rounded-full object-cover shadow-[0_14px_30px_-8px_rgba(0,0,0,0.75),0_0_0_3px_rgba(245,197,24,0.9),0_0_34px_rgba(255,40,130,0.35)] sm:h-24 sm:w-24"
            />
            <h1 className="font-condensed min-w-0 text-[clamp(2.75rem,10vw,4.75rem)] font-bold uppercase leading-[0.88] tracking-[0.005em] text-white [text-shadow:0_3px_0_rgba(0,0,0,0.35),0_10px_28px_rgba(0,0,0,0.65),0_26px_60px_rgba(0,0,0,0.55)]">
              DD Sports <span className="text-[#ff2882]">Hub</span>
            </h1>
          </div>
          <p className="mt-3 text-[17px] font-semibold leading-snug text-[#e2f2e4] [text-shadow:0_2px_10px_rgba(0,0,0,0.7)]">
            Scores. Scorers. Stats. AI tips.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-[rgba(4,26,12,0.55)] px-4 py-2 text-[13px] font-semibold uppercase tracking-[0.04em] text-[#eaf7ec] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-[10px]">
              <span className="live-dot inline-block h-2 w-2 rounded-full bg-[var(--live-dot)]" />
              <b className="font-condensed text-[22px] font-bold leading-none text-white">
                {data?.liveCount ?? 0}
              </b>
              live now
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-[rgba(4,26,12,0.55)] px-4 py-2 text-[13px] font-semibold uppercase tracking-[0.04em] text-[#eaf7ec] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-[10px]">
              <b className="font-condensed text-[22px] font-bold leading-none text-white">
                {totalMatches ?? 0}
              </b>
              {date === today ? "matches today" : "matches"}
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-white/30 bg-[rgba(4,26,12,0.55)] px-4 py-2 text-[13px] font-semibold uppercase tracking-[0.04em] text-[#eaf7ec] shadow-[0_10px_24px_-8px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-[10px]">
              <b className="font-condensed text-[22px] font-bold leading-none text-white">
                {totalGoals}
              </b>
              {date === today ? "goals today" : "goals"}
            </span>
            <button
              type="button"
              aria-label="Refresh scores"
              onClick={() => query.refetch()}
              className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/30 backdrop-blur-sm"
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
          <div
            role="timer"
            aria-label="Match clock"
            className="mt-5 flex items-center gap-3"
          >
            <span
              aria-hidden
              className={`inline-block h-3 w-3 shrink-0 rounded-full ${matchClock.live ? "live-dot bg-[var(--live-dot)]" : "bg-[#f5c518]"}`}
            />
            <span className="font-condensed min-w-0 truncate text-[clamp(1.55rem,5vw,2.4rem)] font-bold uppercase leading-[1.05] tracking-[0.02em] text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.65)]">
              {matchClock.text}
            </span>
          </div>
          <span className="mt-4 inline-block rounded-full bg-[#f5c518] px-3 py-1.5 text-[11.5px] font-bold uppercase tracking-[0.09em] text-[#08130b]">
            {data && data.source === "cache"
              ? "API-Football · Last saved scores"
              : "Live · API-Football"}
          </span>
          <ul aria-hidden className="hero-badges mt-6 flex flex-wrap gap-[11px]">
            {HERO_BADGES.map((src, i) => (
              <li
                key={i}
                className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white p-[7px] shadow-[0_14px_28px_-8px_rgba(0,0,0,0.7),inset_0_1px_0_#fff,inset_0_-3px_6px_rgba(0,0,0,0.12)] sm:h-16 sm:w-16"
              >
                <img
                  src={src}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-contain [filter:drop-shadow(0_3px_3px_rgba(0,0,0,0.30))]"
                />
              </li>
            ))}
          </ul>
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
