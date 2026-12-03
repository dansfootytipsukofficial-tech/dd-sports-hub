import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { HoloBanner } from "./HoloBanner";
import {
AccaSection,
CorrectScores,
FixturesByDay,
Footer,
GameSection,
HowItWorks,
Premium,
RecordSection,
TitleRace,
TopPredictions,
} from "./Sections";
import {
FEATURED_SLUGS,
ProbBar,
TeamBadge,
fmtStamp,
fmtTime,
pickPct,
pickText,
type Board,
type Fixture,
type LeagueBoard,
} from "./ui";

/* ------------------------------------------------------------------ */

function DdBadge({ size = 42 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" style={{ flex: "none" }}>
      <circle cx="24" cy="24" r="22" fill="#2a0a4e" />
      <circle cx="24" cy="24" r="21" fill="none" stroke="#f2b33d" strokeWidth="2.5" />
      <circle cx="24" cy="24" r="16.5" fill="none" stroke="#8a3ffc" strokeWidth="1" opacity="0.7" />
      <text
        x="24"
        y="30.5"
        textAnchor="middle"
        fontFamily="Archivo, sans-serif"
        fontWeight="900"
        fontSize="16"
        fill="#ffffff"
      >
        DD
      </text>
    </svg>
  );
}

function TopBar() {
  const links: Array<[string, string]> = [
    ["#tip", "Today's Tip"],
    ["#acca", "Acca of the Day"],
    ["#correct-score", "Correct Score"],
    ["#predictions", "Predictions"],
    ["#matches", "Matches"],
    ["#record", "The Record"],
    ["#game", "Game"],
    ["#how", "How It Works"],
  ];
  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 60,
        background: "rgba(255,255,255,0.97)",
        color: "#14102a",
        borderBottom: "1px solid #e4def5",
      }}
      className="pt-safe"
    >
      <div className="mx-auto flex w-full max-w-[1180px] items-center gap-3 px-4" style={{ minHeight: 62 }}>
        <a href="#top" className="flex items-center gap-2" style={{ textDecoration: "none", color: "inherit" }}>
          <DdBadge />
          <span>
            <span className="font-display block" style={{ fontWeight: 900, fontSize: 17, lineHeight: 1 }}>
              DD Sports Hub
            </span>
            <span className="mono-tag block" style={{ fontSize: 9.5, color: "#7a2ff2", marginTop: 3 }}>
              Dan&rsquo;s Footy Tips UK
            </span>
          </span>
        </a>
        <nav aria-label="Page sections" className="ml-auto hidden items-center gap-1 lg:flex">
          {links.map(([href, label]) => (
            <a
              key={href}
              href={href}
              style={{
                textDecoration: "none",
                fontWeight: 600,
                fontSize: 13.5,
                color: "#2b2450",
                padding: "8px 10px",
                borderRadius: 10,
              }}
            >
              {label}
            </a>
          ))}
        </nav>
        <a
          href="#premium"
          className="font-display"
          style={{
            marginLeft: "auto",
            background: "#5b21b6",
            color: "#fff",
            textDecoration: "none",
            fontWeight: 800,
            fontSize: 13.5,
            padding: "10px 16px",
            borderRadius: 12,
            boxShadow: "0 8px 22px rgba(91,33,182,0.35)",
          }}
        >
          Premium · Coming Soon
        </a>
      </div>
      <nav aria-label="Page sections" className="flex gap-1 overflow-x-auto px-3 pb-2 lg:hidden">
        {links.map(([href, label]) => (
          <a
            key={href}
            href={href}
            style={{
              flex: "none",
              textDecoration: "none",
              fontWeight: 600,
              fontSize: 12.5,
              color: "#2b2450",
              background: "#f0ebfd",
              padding: "7px 11px",
              borderRadius: 99,
            }}
          >
            {label}
          </a>
        ))}
      </nav>
    </header>
  );
}

/* ------------------------------------------------------------------ */

interface HeadlinePick {
  league: LeagueBoard;
  fixture: Fixture;
  dayLabel: string;
}

function bestPick(board: Board): HeadlinePick | null {
  const days = board.feed?.days ?? [];
  // Featured leagues first: the Tip of the Day comes from the eight
  // leagues Dan covers every week whenever one of them has a read.
  for (const featuredOnly of [true, false]) {
    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      if (!day) continue;
      let best: HeadlinePick | null = null;
      for (const league of day.leagues) {
        if (featuredOnly && !FEATURED_SLUGS.has(league.slug)) continue;
        for (const fixture of league.fixtures) {
          if (!fixture.prediction || fixture.statusShort !== "NS") continue;
          if (!best || pickPct(fixture.prediction) > pickPct(best.fixture.prediction as NonNullable<Fixture["prediction"]>)) {
            best = { league, fixture, dayLabel: d === 0 ? "Today" : "Tomorrow" };
          }
        }
      }
      if (best) return best;
    }
  }
  return null;
}

function TipBanner({
  board,
  pick,
}: {
  board: Board;
  pick: HeadlinePick | null;
}) {
  return (
    <div
      id="tip"
      style={{
        background: "linear-gradient(92deg,#2a0a4e 0%,#4c1d95 55%,#6d28d9 100%)",
        borderBottom: "2px solid var(--gold)",
        color: "#fff",
      }}
    >
      <div className="mx-auto flex w-full max-w-[1180px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <span
          className="mono-tag"
          style={{
            background: "var(--gold)",
            color: "#241300",
            fontWeight: 700,
            fontSize: 11,
            padding: "8px 10px",
            borderRadius: 8,
            flex: "none",
          }}
        >
          ★ Dan&rsquo;s Tip of the Day
        </span>
        {pick?.fixture.prediction ? (
          <>
            <p style={{ fontSize: 15 }}>
              <strong style={{ fontSize: 16.5 }}>
                {pickText(pick.fixture.prediction)}
              </strong>{" "}
              — {pick.fixture.home.name} v {pick.fixture.away.name}, predicted{" "}
              {pick.fixture.prediction.scoreHome}–{pick.fixture.prediction.scoreAway}
              <span style={{ color: "#e6dcff" }}> · {pick.dayLabel.toLowerCase()}</span>
            </p>
            <p style={{ color: "#e6dcff", fontSize: 13.5, flex: "1 1 260px", lineHeight: 1.45 }}>
              {pick.fixture.prediction.reason}
              <span style={{ display: "block", fontSize: 11.5, color: "#c9bdf5", marginTop: 2 }}>
                Model read from the stats — form, record and league position.
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="mono-tag"
                style={{
                  background: "rgba(124,188,84,0.18)",
                  color: "#a5d68a",
                  border: "1px solid rgba(124,188,84,0.45)",
                  fontSize: 10.5,
                  fontWeight: 700,
                  padding: "8px 11px",
                  borderRadius: 99,
                }}
              >
                ✓ Tracked automatically
              </span>
            </div>
            <p style={{ width: "100%", fontSize: 12.5, color: "#c9bdf5" }}>
              Picked by the computer — no need to log anything, it tracks itself.
            </p>
          </>
        ) : (
          <p style={{ fontSize: 15 }}>
            <strong>No tip yet.</strong>{" "}
            <span style={{ color: "#e6dcff" }}>
              {board.feed
                ? "The model has no strong read on the next two days' fixtures yet — it only calls a match when the real numbers support it."
                : "The first feed refresh has not landed yet. Tap Refresh below and the day's tip will be worked out from real fixtures."}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

function TopPickCard({ pick }: { pick: HeadlinePick }) {
  const { league, fixture } = pick;
  const p = fixture.prediction;
  if (!p) return null;
  return (
    <article
      style={{
        background: "linear-gradient(160deg,#1d1433,#120a24)",
        border: "1px solid var(--border)",
        borderRadius: 18,
        padding: "18px",
        boxShadow: "0 24px 50px rgba(0,0,0,0.5)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="mono-tag" style={{ fontSize: 10, color: "var(--dim)" }}>
          {league.name}
        </p>
        <p className="mono-tag" style={{ fontSize: 10, color: "var(--green)" }}>
          ● {pick.dayLabel}&rsquo;s top prediction
        </p>
      </div>
      <div className="mt-4 flex items-center justify-between gap-2">
        <div style={{ textAlign: "center", width: 96 }}>
          <div className="flex justify-center">
            <TeamBadge logo={fixture.home.logo} name={fixture.home.name} size={52} />
          </div>
          <p style={{ fontWeight: 700, fontSize: 13.5, marginTop: 6 }}>{fixture.home.name}</p>
        </div>
        <div style={{ textAlign: "center" }}>
          <p className="font-display" style={{ fontWeight: 900, fontSize: 30 }}>
            {fmtTime(fixture.kickoff)}
          </p>
          <p className="mono-tag" style={{ fontSize: 9.5, color: "var(--dim)" }}>
            Kick-off
          </p>
        </div>
        <div style={{ textAlign: "center", width: 96 }}>
          <div className="flex justify-center">
            <TeamBadge logo={fixture.away.logo} name={fixture.away.name} size={52} />
          </div>
          <p style={{ fontWeight: 700, fontSize: 13.5, marginTop: 6 }}>{fixture.away.name}</p>
        </div>
      </div>
      <div className="mt-4">
        <ProbBar p={p} height={9} />
        <div className="mt-1 flex justify-between" style={{ fontSize: 11.5, color: "var(--dim)" }}>
          <span>
            {fixture.home.name} {p.homePct}%
          </span>
          <span>{p.drawPct}%</span>
          <span>
            {fixture.away.name} {p.awayPct}%
          </span>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span
          style={{
            background: "rgba(124,188,84,0.16)",
            color: "#a5d68a",
            border: "1px solid rgba(124,188,84,0.4)",
            fontWeight: 700,
            fontSize: 13,
            padding: "7px 12px",
            borderRadius: 99,
          }}
        >
          Pick: {pickText(p)}
        </span>
        <span className="font-display" style={{ fontWeight: 900, fontSize: 20, color: "var(--gold)" }}>
          {p.scoreHome}–{p.scoreAway}
        </span>
      </div>
    </article>
  );
}

function Ticker({ board }: { board: Board }) {
  const items = useMemo(() => {
    const out: Array<{ key: string; text: string; pick: string }> = [];
    for (const day of board.feed?.days ?? []) {
      for (const league of day.leagues) {
        if (!FEATURED_SLUGS.has(league.slug)) continue;
        for (const fixture of league.fixtures) {
          if (fixture.prediction && fixture.statusShort === "NS") {
            out.push({
              key: fixture.id,
              text: `${fixture.home.name} – ${fixture.away.name}`,
              pick: pickText(fixture.prediction),
            });
          }
        }
      }
    }
    return out.slice(0, 18);
  }, [board.feed]);
  if (items.length === 0) return null;
  const track = [...items, ...items];
  return (
    <div
      className="ticker"
      aria-hidden="true"
      style={{
        background: "#0e2410",
        borderTop: "1px solid rgba(124,188,84,0.35)",
        borderBottom: "1px solid rgba(124,188,84,0.35)",
        overflow: "hidden",
        padding: "9px 0",
      }}
    >
      <div className="ticker-track" style={{ display: "flex", gap: 44, width: "max-content", paddingRight: 44 }}>
        {track.map((item, i) => (
          <span key={`${item.key}-${i}`} style={{ fontSize: 13, whiteSpace: "nowrap", color: "#d7e8c8" }}>
            {item.text} <strong style={{ color: "#a5d68a" }}>{item.pick}</strong>
            <span style={{ color: "#5c7a45", marginLeft: 44 }}>◆</span>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export function App() {
  const queryClient = useQueryClient();
  const board = useQuery({ queryKey: ["board"], queryFn: () => api.getBoard({}) });
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [tipError, setTipError] = useState<string | null>(null);
  const [loggingId, setLoggingId] = useState<string | null>(null);
  const autoTried = useRef(false);

  const refresh = useMutation({
    mutationFn: () => api.refreshFeed({}),
    onSuccess: (res) => {
      setRefreshNote(
        res.ok
          ? `Feed updated — ${res.fixtureCount} fixtures, ${res.predictionCount} predictions${res.autoLogged ? `, ${res.autoLogged} computer pick${res.autoLogged === 1 ? "" : "s"} tracked` : ""}${res.tipsSettled ? `, ${res.tipsSettled} tip${res.tipsSettled === 1 ? "" : "s"} settled` : ""}${res.settledCount ? `, ${res.settledCount} game call${res.settledCount === 1 ? "" : "s"} settled` : ""}.`
          : (res.error ?? "The feed did not answer. Showing the last saved scores."),
      );
      void queryClient.invalidateQueries({ queryKey: ["board"] });
    },
    onError: (e) =>
      setRefreshNote(e instanceof Error ? e.message : "The refresh did not finish. Try again."),
  });
  const refreshMutate = refresh.mutate;

  useEffect(() => {
    if (!board.data || autoTried.current) return;
    const feed = board.data.feed;
    const staleAfterMs = 3 * 3600 * 1000;
    if (!feed || !feed.fetchedAt || Date.now() - new Date(feed.fetchedAt).getTime() > staleAfterMs) {
      autoTried.current = true;
      refreshMutate();
    }
  }, [board.data, refreshMutate]);

  const logTip = useMutation({
    mutationFn: (fixtureId: string) => api.logTip({ fixtureId }),
    onMutate: (fixtureId) => {
      setLoggingId(fixtureId);
      setTipError(null);
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["board"] }),
    onError: (e) =>
      setTipError(e instanceof Error ? e.message : "That tip did not save. Try again."),
    onSettled: () => setLoggingId(null),
  });

  const data = board.data;
  const headline = useMemo(() => (data ? bestPick(data) : null), [data]);

  return (
    <div id="top" style={{ background: "var(--bg)", minHeight: "100vh" }}>
      <TopBar />
      {data ? <TipBanner board={data} pick={headline} /> : null}

      {/* Hero */}
      <div
        style={{
          background:
            "radial-gradient(900px 480px at 85% -10%, rgba(138,63,252,0.35), transparent 60%), radial-gradient(700px 420px at 8% 110%, rgba(47,125,31,0.22), transparent 60%), linear-gradient(180deg,#0d0618 0%, #150829 100%)",
        }}
      >
        <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-4 pb-12 pt-10 lg:grid-cols-2 lg:items-center">
          <div className="min-w-0">
            <p
              className="mono-tag inline-flex items-center gap-2"
              style={{
                fontSize: 10.5,
                background: "rgba(255,255,255,0.07)",
                border: "1px solid var(--border)",
                padding: "7px 12px",
                borderRadius: 99,
                color: "var(--text)",
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: 99, background: "var(--green)", display: "inline-block" }} />
              Real fixtures · Stats engine reads every match
            </p>
            <h1
              className="font-display"
              style={{
                fontWeight: 900,
                fontSize: "clamp(38px,7vw,62px)",
                lineHeight: 1.02,
                letterSpacing: "-0.02em",
                marginTop: 16,
              }}
            >
              Today&rsquo;s football,{" "}
              <span style={{ color: "var(--gold)" }}>called by the numbers</span> — every pick
              shows its stats.
            </h1>
            <p style={{ color: "var(--dim)", lineHeight: 1.6, marginTop: 14, maxWidth: 520, fontSize: 16 }}>
              Every fixture run through form, season records and league position across the
              leagues Dan covers. The model shows its working on every pick — then the
              computer logs its own picks and settles them from the real scores, so the
              record below builds itself with nothing for Dan to do.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#predictions"
                className="font-display"
                style={{
                  background: "var(--gold)",
                  color: "#241300",
                  textDecoration: "none",
                  fontWeight: 800,
                  padding: "13px 22px",
                  borderRadius: 12,
                  boxShadow: "0 10px 26px rgba(242,179,61,0.3)",
                }}
              >
                See all predictions →
              </a>
              <a
                href="#game"
                style={{
                  background: "rgba(255,255,255,0.08)",
                  color: "#fff",
                  textDecoration: "none",
                  fontWeight: 700,
                  padding: "13px 22px",
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.25)",
                }}
              >
                Play the prediction game
              </a>
            </div>
            <div
              style={{
                marginTop: 18,
                border: "1px solid rgba(242,179,61,0.4)",
                borderRadius: 12,
                padding: "12px 16px",
                maxWidth: 430,
                background: "rgba(242,179,61,0.06)",
              }}
            >
              <p style={{ fontSize: 13.5, lineHeight: 1.5 }}>
                <strong>DD Premium</strong>{" "}
                <span style={{ color: "var(--gold-soft)", fontWeight: 700 }}>coming soon</span>
                <br />
                <span style={{ color: "var(--dim)" }}>
                  Every league, every model read — free while the Hub grows.
                </span>
              </p>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <HoloBanner />
            {headline ? <TopPickCard pick={headline} /> : null}
          </div>
        </div>

        {/* Feed status */}
        <div className="mx-auto w-full max-w-[1180px] px-4 pb-6">
          {board.isPending ? (
            <p style={{ color: "var(--dim)" }}>Loading the board…</p>
          ) : board.error ? (
            <p role="alert" style={{ color: "var(--red)" }}>
              The board could not load.{" "}
              <button
                type="button"
                onClick={() => void board.refetch()}
                style={{ color: "var(--accent-soft)", background: "none", border: 0, fontWeight: 700, cursor: "pointer" }}
              >
                Try again
              </button>
            </p>
          ) : data?.feed ? (
            <div className="flex flex-wrap items-center gap-3">
              <p style={{ color: "var(--dim)", fontSize: 13 }}>
                Fixtures &amp; scores: <strong style={{ color: "var(--text)" }}>ESPN</strong> ·
                Updated {fmtStamp(data.feed.fetchedAt)} (London)
                {data.feed.source === "cache" ? " · last saved snapshot" : ""}
              </p>
              <button
                type="button"
                disabled={refresh.isPending}
                onClick={() => refresh.mutate()}
                style={{
                  background: "rgba(255,255,255,0.08)",
                  color: "#fff",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: "8px 14px",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                {refresh.isPending ? "Refreshing…" : "Refresh now"}
              </button>
              {refreshNote ? (
                <span style={{ color: "var(--green)", fontSize: 13 }}>{refreshNote}</span>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <p style={{ color: "var(--dim)", fontSize: 13.5 }}>
                No fixtures loaded yet — the first refresh pulls today&rsquo;s and
                tomorrow&rsquo;s matches from ESPN.
              </p>
              <button
                type="button"
                disabled={refresh.isPending}
                onClick={() => refresh.mutate()}
                style={{
                  background: "var(--gold)",
                  color: "#241300",
                  border: 0,
                  borderRadius: 10,
                  padding: "9px 16px",
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: "pointer",
                }}
              >
                {refresh.isPending ? "Fetching fixtures…" : "Load today's fixtures"}
              </button>
              {refreshNote ? (
                <span style={{ color: "var(--gold-soft)", fontSize: 13 }}>{refreshNote}</span>
              ) : null}
            </div>
          )}
          {data?.feed?.stale ? (
            <p
              role="status"
              style={{
                marginTop: 10,
                background: "rgba(242,179,61,0.12)",
                border: "1px solid rgba(242,179,61,0.5)",
                color: "var(--gold-soft)",
                borderRadius: 10,
                padding: "9px 13px",
                fontSize: 13,
              }}
            >
              Showing the last saved scores from {fmtStamp(data.feed.fetchedAt)} — these are
              not live. {data.feed.error ?? "The latest refresh did not bring fresh data."}
            </p>
          ) : data?.feed?.error ? (
            <p role="status" style={{ marginTop: 10, color: "var(--gold-soft)", fontSize: 13 }}>
              {data.feed.error}
            </p>
          ) : null}
          {tipError ? (
            <p role="alert" style={{ marginTop: 10, color: "var(--red)", fontSize: 13.5 }}>
              {tipError}
            </p>
          ) : null}
        </div>
      </div>

      {data ? <Ticker board={data} /> : null}

      {data ? (
        <main>
          <AccaSection board={data} />
          <CorrectScores board={data} />
          <TopPredictions
            board={data}
            onLogTip={(id) => logTip.mutate(id)}
            loggingId={loggingId}
          />
          <RecordSection board={data} />
          <GameSection board={data} />
          <TitleRace board={data} />
          <FixturesByDay board={data} />
          <HowItWorks />
          <Premium />
          <Footer />
        </main>
      ) : board.isPending ? (
        <main className="mx-auto w-full max-w-[1180px] px-4 py-16">
          <p style={{ color: "var(--dim)" }}>Loading your board…</p>
        </main>
      ) : null}
    </div>
  );
}
