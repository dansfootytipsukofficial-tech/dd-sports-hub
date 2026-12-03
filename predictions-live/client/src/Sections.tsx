import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import {
ConfidenceChip,
FINAL,
LIVE,
ProbBar,
SectionHead,
TeamBadge,
fmtDayLong,
fmtTime,
pickPct,
pickText,
type Acca,
type AccaLeg,
type Board,
type DayBoard,
type Fixture,
type LeagueBoard,
type Prediction,
} from "./ui";

const FEATURED = [
  "UEFA Champions League",
  "UEFA Europa League",
  "UEFA Conference League",
  "Premier League",
  "La Liga",
  "Serie A",
  "Ligue 1",
  "Bundesliga",
  "Dutch Eredivisie",
  "Portuguese Primeira Liga",
  "Turkish Süper Lig",
  "Scottish Premiership",
  "Czech First League",
  "Saudi Professional League",
  "Copa del Rey",
  "Coppa Italia",
  "DFB-Pokal",
  "KNVB Beker",
];

// Filter chips key off the ESPN slug, because ESPN's display names differ
// ("English Premier League", "Spanish LALIGA", ...).
const FEATURED_FILTERS: Array<{ slug: string; label: string }> = [
  { slug: "uefa.champions", label: "Champions League" },
  { slug: "eng.1", label: "Premier League" },
  { slug: "esp.1", label: "La Liga" },
  { slug: "ita.1", label: "Serie A" },
  { slug: "fra.1", label: "Ligue 1" },
  { slug: "ger.1", label: "Bundesliga" },
  { slug: "sco.1", label: "Scottish Premiership" },
  { slug: "cze.1", label: "Czech First League" },
];

function allFixtures(day: DayBoard | undefined): Array<{ league: LeagueBoard; fixture: Fixture }> {
  if (!day) return [];
  const out: Array<{ league: LeagueBoard; fixture: Fixture }> = [];
  for (const league of day.leagues) {
    for (const fixture of league.fixtures) out.push({ league, fixture });
  }
  return out;
}

function predicted(day: DayBoard | undefined) {
  return allFixtures(day).filter(
    (x) => x.fixture.prediction !== null && x.fixture.statusShort === "NS",
  );
}

/* ------------------------------------------------------------------ */
/* Prediction card                                                     */
/* ------------------------------------------------------------------ */

export function PredictionCard({
  league,
  fixture,
  logged,
  logging,
  onLogTip,
}: {
  league: LeagueBoard;
  fixture: Fixture;
  logged: boolean;
  logging: boolean;
  onLogTip: (fixtureId: string) => void;
}) {
  const p = fixture.prediction;
  if (!p) return null;
  return (
    <article
      style={{
        background: "var(--surface)",
        color: "var(--ink)",
        borderRadius: "var(--radius)",
        padding: "16px 18px",
        boxShadow: "0 14px 34px rgba(5,2,16,0.35)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="mono-tag" style={{ fontSize: 10, color: "var(--ink-mut)" }}>
          {league.name}
        </p>
        <ConfidenceChip level={p.confidence} />
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {[
          { team: fixture.home, pct: p.homePct },
          { team: fixture.away, pct: p.awayPct },
        ].map((row) => (
          <div key={row.team.name} className="flex items-center gap-3">
            <TeamBadge logo={row.team.logo} name={row.team.name} size={30} />
            <span style={{ fontWeight: 700, fontSize: 15, flex: 1 }}>{row.team.name}</span>
            <span
              className="font-display"
              style={{ fontWeight: 800, color: row.pct >= 50 ? "#5b21b6" : "var(--ink-mut)" }}
            >
              {row.pct}%
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3">
        <ProbBar p={p} />
        <div
          className="mt-1 flex justify-between"
          style={{ fontSize: 11, color: "var(--ink-mut)" }}
        >
          <span>1 · {p.homePct}%</span>
          <span>X · {p.drawPct}%</span>
          <span>2 · {p.awayPct}%</span>
        </div>
      </div>
      <p style={{ fontSize: 13, color: "var(--ink-mut)", marginTop: 10, lineHeight: 1.45 }}>
        {p.reason}
      </p>
      <div className="mt-3 flex items-center gap-2 flex-wrap">
        <span
          style={{
            background: "#e6e0fb",
            color: "#4c1d95",
            fontWeight: 700,
            fontSize: 13,
            padding: "6px 10px",
            borderRadius: 9,
          }}
        >
          {pickText(p)}
        </span>
        <span className="font-display" style={{ fontWeight: 800, color: "#b3541e", fontSize: 15 }}>
          {p.scoreHome}–{p.scoreAway}
        </span>
        <span style={{ fontSize: 11, color: "var(--ink-mut)" }}>
          most likely score · {p.scorePct}%
        </span>
        <button
          type="button"
          disabled={logged || logging}
          onClick={() => onLogTip(fixture.id)}
          aria-label={`Add your own tip for ${fixture.home.name} versus ${fixture.away.name}`}
          style={{
            marginLeft: "auto",
            background: logged ? "#e3f3d8" : "#2f7d1f",
            color: logged ? "#2f7d1f" : "#fff",
            fontWeight: 700,
            fontSize: 13,
            padding: "8px 14px",
            borderRadius: 10,
            border: 0,
            cursor: logged ? "default" : "pointer",
          }}
        >
          {logged ? "Tracked ✓" : logging ? "Adding…" : "Add your own tip"}
        </button>
      </div>
      <p style={{ fontSize: 11, color: "var(--ink-mut)", marginTop: 8 }}>
        Kick-off {fmtTime(fixture.kickoff)} · Model read from the stats ({p.basis})
      </p>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/* Correct score calls                                                 */
/* ------------------------------------------------------------------ */

export function CorrectScores({ board }: { board: Board }) {
  const [dayIdx, setDayIdx] = useState(0);
  const feed = board.feed;
  const day = feed?.days[dayIdx];
  const calls = predicted(day)
    .sort(
      (a, b) =>
        (b.fixture.prediction?.scorePct ?? 0) - (a.fixture.prediction?.scorePct ?? 0),
    )
    .slice(0, 8);
  return (
    <section id="correct-score" className="mx-auto w-full max-w-[1180px] px-4 pt-12">
      <SectionHead
        kicker="Most likely scores"
        title="Correct Score Calls"
        right="The most likely scorelines across every covered league and cup, worked out by the stats engine."
      />
      <div className="mt-5 flex gap-2" role="group" aria-label="Choose day for correct scores">
        {["Today", "Tomorrow"].map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => setDayIdx(i)}
            aria-pressed={dayIdx === i}
            style={{
              background: dayIdx === i ? "var(--gold)" : "rgba(255,255,255,0.08)",
              color: dayIdx === i ? "#241300" : "#fff",
              border: dayIdx === i ? "0" : "1px solid rgba(255,255,255,0.25)",
              fontWeight: 700,
              padding: "10px 18px",
              borderRadius: 12,
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {calls.length === 0 ? (
        <p style={{ color: "var(--dim)", marginTop: 18 }}>
          No matches with a model read {dayIdx === 0 ? "today" : "tomorrow"} yet. When the
          fixtures are in and the numbers support a call, the scorelines land here.
        </p>
      ) : (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {calls.map(({ league, fixture }) => {
            const p = fixture.prediction;
            if (!p) return null;
            return (
              <article
                key={fixture.id}
                style={{
                  background: "var(--surface)",
                  color: "var(--ink)",
                  borderRadius: 14,
                  padding: "16px",
                  textAlign: "center",
                }}
              >
                <p className="mono-tag" style={{ fontSize: 10, color: "var(--ink-mut)" }}>
                  {league.name}
                </p>
                <p style={{ fontWeight: 700, fontSize: 14, marginTop: 6 }}>
                  {fixture.home.name} – {fixture.away.name}
                </p>
                <p
                  className="font-display"
                  style={{ fontWeight: 900, fontSize: 34, color: "#b3541e", marginTop: 6 }}
                >
                  {p.scoreHome} : {p.scoreAway}
                </p>
                <p style={{ fontSize: 12, color: "var(--ink-mut)" }}>
                  {p.scorePct}% · kick-off {fmtTime(fixture.kickoff)}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Today's top predictions                                             */
/* ------------------------------------------------------------------ */

export function TopPredictions({
  board,
  onLogTip,
  loggingId,
}: {
  board: Board;
  onLogTip: (fixtureId: string) => void;
  loggingId: string | null;
}) {
  const [filter, setFilter] = useState<string>("All");
  const day = board.feed?.days[0];
  const all = predicted(day);
  const loggedIds = useMemo(
    () =>
      new Set(
        board.record.tips
          .filter((t) => t.fixtureId)
          .map((t) => t.fixtureId as string),
      ),
    [board.record.tips],
  );
  // Chips for every league with a read today, featured eight first (in
  // the Hub's order), then the rest in board order.
  const leagueFilters = useMemo(() => {
    const present = new Map(all.map((x) => [x.league.slug, x.league.name]));
    const featured = FEATURED_FILTERS.filter((f) => present.has(f.slug)).map((f) => ({
      slug: f.slug,
      label: f.label,
    }));
    const featuredSlugs = new Set(featured.map((f) => f.slug));
    const rest: Array<{ slug: string; label: string }> = [];
    for (const [slug, name] of present) {
      if (!featuredSlugs.has(slug)) rest.push({ slug, label: name });
    }
    return [...featured, ...rest];
  }, [all]);
  const shown =
    filter === "All"
      ? [...all]
          .sort((a, b) => pickPct(b.fixture.prediction as Prediction) - pickPct(a.fixture.prediction as Prediction))
          .slice(0, 12)
      : all.filter((x) => x.league.slug === filter);
  return (
    <section id="predictions" className="mx-auto w-full max-w-[1180px] px-4 pt-14">
      <SectionHead
        kicker="Model's best reads"
        title="Today's Top Predictions"
        right="The model's strongest reads across every covered league and cup. Every percentage is computed from real form, records and league position — and the computer tracks these picks itself, so there is nothing to log."
      />
      <div className="mt-5 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter predictions by league">
        {[{ slug: "All", label: "All" }, ...leagueFilters].map((f) => (
          <button
            key={f.slug}
            type="button"
            onClick={() => setFilter(f.slug)}
            aria-pressed={filter === f.slug}
            style={{
              flex: "none",
              background: filter === f.slug ? "var(--accent)" : "rgba(255,255,255,0.07)",
              color: "#fff",
              border: filter === f.slug ? "0" : "1px solid var(--border)",
              fontWeight: 600,
              fontSize: 13,
              padding: "8px 14px",
              borderRadius: 99,
              cursor: "pointer",
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p style={{ color: "var(--dim)", marginTop: 18 }}>
          No predictions to show for this filter right now. The model only calls a match
          when the form, record or table data behind it is real.
        </p>
      ) : (
        <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shown.map(({ league, fixture }) => (
            <PredictionCard
              key={fixture.id}
              league={league}
              fixture={fixture}
              logged={loggedIds.has(fixture.id)}
              logging={loggingId === fixture.id}
              onLogTip={onLogTip}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Daniel's record                                                     */
/* ------------------------------------------------------------------ */

export function RecordSection({ board }: { board: Board }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const setResult = useMutation({
    mutationFn: async (args: { tipId: number; result: "landed" | "lost" | "void" | "pending" }) =>
      api.setTipResult(args),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["board"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "That did not save. Try again."),
  });
  const deleteTip = useMutation({
    mutationFn: async (tipId: number) => api.deleteTip({ tipId }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["board"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "That did not save. Try again."),
  });
  const r = board.record;
  const accaRec = board.acca.record;
  const tiles = [
    {
      big: r.hitRate !== null ? `${r.hitRate}%` : "—",
      label: "Hit rate",
      sub:
        r.landed + r.lost > 0
          ? `${r.landed} of ${r.landed + r.lost} decided picks landed`
          : "No decided picks yet",
      color: "#2f7d1f",
      bg: "#e9f5e0",
    },
    {
      big: String(r.landed),
      label: "Picks landed",
      sub: `${r.lost} lost · ${r.voidCount} void`,
      color: "#0e7490",
      bg: "var(--surface)",
    },
    {
      big: String(r.streak),
      label: "Current streak",
      sub: r.streak > 0 ? "landed in a row" : "No run going yet",
      color: "#5b21b6",
      bg: "var(--surface)",
    },
    {
      big: String(r.total),
      label: "Picks tracked",
      sub: `${r.pending} still to play`,
      color: "#b3541e",
      bg: "var(--surface)",
    },
    {
      big: String(accaRec.won),
      label: "Accas won",
      sub:
        accaRec.won + accaRec.lost > 0
          ? `${accaRec.lost} lost · all-or-nothing`
          : "No acca settled yet",
      color: "#8a6d00",
      bg: "var(--surface)",
    },
  ];
  return (
    <section id="record" className="mx-auto w-full max-w-[1180px] px-4 pt-14">
      <SectionHead
        kicker="The computer's record"
        title="Picked by the Computer — It Tracks Itself"
        right="Picked by the computer — no need to log anything, it tracks itself. The Tip of the Day, the top predictions and the Acca of the Day are logged by the computer at every refresh and settled from the real full-time scores: landed, lost or void."
      />
      <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <div
            key={t.label}
            style={{
              background: t.bg,
              color: "var(--ink)",
              borderRadius: 14,
              padding: "18px 16px",
              textAlign: "center",
            }}
          >
            <p className="font-display" style={{ fontWeight: 900, fontSize: 36, color: t.color }}>
              {t.big}
            </p>
            <p style={{ fontWeight: 700, fontSize: 14 }}>{t.label}</p>
            <p style={{ fontSize: 12, color: "var(--ink-mut)" }}>{t.sub}</p>
          </div>
        ))}
      </div>
      {error ? (
        <p role="alert" style={{ color: "var(--red)", marginTop: 12 }}>
          {error}
        </p>
      ) : null}
      {r.tips.length === 0 ? (
        <p style={{ color: "var(--dim)", marginTop: 16 }}>
          No picks tracked yet. The computer logs its Tip of the Day and top predictions
          at every refresh — tap Refresh at the top and the record starts building itself
          from real results. You never have to log a thing.
        </p>
      ) : (
        <ul className="mt-5 flex flex-col gap-2">
          {r.tips.map((tip) => (
            <li
              key={tip.id}
              style={{
                background: "rgba(255,255,255,0.05)",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "12px 14px",
              }}
              className="flex flex-wrap items-center gap-3"
            >
              <div style={{ flex: "1 1 220px" }}>
                <p style={{ fontWeight: 700, fontSize: 14 }}>
                  {tip.homeTeam} v {tip.awayTeam}
                </p>
                <p style={{ fontSize: 12, color: "var(--dim)" }}>
                  {tip.leagueName} · {tip.pickLabel}
                </p>
              </div>
              <span
                className="mono-tag"
                style={{
                  fontSize: 10,
                  padding: "4px 9px",
                  borderRadius: 99,
                  background:
                    tip.status === "landed"
                      ? "#2f7d1f"
                      : tip.status === "lost"
                        ? "#b3354a"
                        : tip.status === "void"
                          ? "#5d5478"
                          : "#8a3ffc",
                  color: "#fff",
                }}
              >
                {tip.status}
              </span>
              <span
                className="mono-tag"
                style={{
                  fontSize: 10,
                  padding: "4px 9px",
                  borderRadius: 99,
                  background: tip.source === "auto" ? "rgba(124,188,84,0.18)" : "rgba(255,255,255,0.1)",
                  color: tip.source === "auto" ? "#a5d68a" : "var(--dim)",
                  border: "1px solid var(--border)",
                }}
              >
                {tip.source === "auto" ? "Computer pick" : "Added by you"}
              </span>
              {tip.source === "auto" ? (
                tip.status === "pending" ? (
                  <span style={{ fontSize: 12.5, color: "var(--dim)" }}>
                    Settles itself from the full-time score
                  </span>
                ) : null
              ) : tip.status === "pending" ? (
                <div className="flex gap-2">
                  {(
                    [
                      ["landed", "Landed"],
                      ["lost", "Lost"],
                      ["void", "Void"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      disabled={setResult.isPending}
                      onClick={() => setResult.mutate({ tipId: tip.id, result: value })}
                      aria-label={`Mark ${tip.homeTeam} versus ${tip.awayTeam} tip as ${label}`}
                      style={{
                        background: "rgba(255,255,255,0.1)",
                        color: "#fff",
                        border: "1px solid var(--border)",
                        borderRadius: 9,
                        padding: "7px 12px",
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={setResult.isPending}
                  onClick={() => setResult.mutate({ tipId: tip.id, result: "pending" })}
                  aria-label={`Reopen the tip on ${tip.homeTeam} versus ${tip.awayTeam}`}
                  style={{
                    background: "transparent",
                    color: "var(--accent-soft)",
                    border: 0,
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                    padding: "7px 8px",
                  }}
                >
                  Reopen
                </button>
              )}
              {tip.source === "manual" ? (
                <button
                  type="button"
                  disabled={deleteTip.isPending}
                  onClick={() => deleteTip.mutate(tip.id)}
                  aria-label={`Delete the tip on ${tip.homeTeam} versus ${tip.awayTeam}`}
                  style={{
                    background: "transparent",
                    color: "var(--red)",
                    border: 0,
                    fontWeight: 600,
                    fontSize: 13,
                    cursor: "pointer",
                    padding: "7px 8px",
                  }}
                >
                  Delete
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p style={{ color: "var(--dim)", fontSize: 13, marginTop: 14, lineHeight: 1.55 }}>
        Adding a tip of your own is an optional extra — use &ldquo;Add your own tip&rdquo;
        on any prediction card if you want one in the record. It settles itself from the
        real score too, and you can mark or delete it by hand. The computer&rsquo;s picks
        need nothing from you at all.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Prediction game                                                     */
/* ------------------------------------------------------------------ */

function Stepper({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-label={`One fewer goal for ${label}`}
        onClick={() => onChange(Math.max(0, value - 1))}
        style={stepperBtn}
      >
        −
      </button>
      <span
        className="font-display"
        aria-label={`${label} goals`}
        style={{ fontWeight: 900, fontSize: 26, minWidth: 28, textAlign: "center" }}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label={`One more goal for ${label}`}
        onClick={() => onChange(Math.min(15, value + 1))}
        style={stepperBtn}
      >
        +
      </button>
    </div>
  );
}

const stepperBtn: CSSProperties = {
  width: 38,
  height: 38,
  borderRadius: 10,
  background: "rgba(255,255,255,0.1)",
  color: "#fff",
  border: "1px solid var(--border)",
  fontSize: 18,
  fontWeight: 700,
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
};

function NameForm({ current }: { current: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => api.savePlayerName({ name: name.trim() }),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["board"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "That name did not save."),
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) {
          setError("Your card needs a name — type one first.");
          return;
        }
        save.mutate();
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <label htmlFor="player-name" style={{ fontSize: 13, color: "var(--dim)" }}>
        Name on your card
      </label>
      <input
        id="player-name"
        name="name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        style={{
          background: "rgba(255,255,255,0.08)",
          border: "1px solid var(--border)",
          borderRadius: 10,
          color: "#fff",
          padding: "8px 12px",
          fontSize: 14,
          minWidth: 150,
        }}
      />
      <button
        type="submit"
        disabled={save.isPending}
        style={{
          background: "var(--accent)",
          color: "#fff",
          border: 0,
          borderRadius: 10,
          padding: "8px 14px",
          fontWeight: 700,
          fontSize: 13,
          cursor: "pointer",
        }}
      >
        {save.isPending ? "Saving…" : "Save name"}
      </button>
      {error ? (
        <span role="alert" style={{ color: "var(--red)", fontSize: 13 }}>
          {error}
        </span>
      ) : null}
    </form>
  );
}

export function GameSection({ board }: { board: Board }) {
  const queryClient = useQueryClient();
  const candidates = useMemo(() => {
    const now = Date.now();
    return [...(board.feed?.days ?? [])]
      .flatMap((d) => allFixtures(d))
      .filter(
        (x) =>
          x.fixture.statusShort === "NS" &&
          x.fixture.prediction !== null &&
          new Date(x.fixture.kickoff).getTime() > now,
      )
      .sort((a, b) => a.fixture.kickoff.localeCompare(b.fixture.kickoff));
  }, [board.feed]);

  const [selectedId, setSelectedId] = useState<string>("");
  const selected =
    candidates.find((c) => c.fixture.id === selectedId) ?? candidates[0];
  const [callH, setCallH] = useState(0);
  const [callA, setCallA] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (selected?.fixture.prediction) {
      setCallH(selected.fixture.prediction.scoreHome);
      setCallA(selected.fixture.prediction.scoreAway);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.fixture.id]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Pick a match first.");
      return api.submitPick({
        fixtureId: selected.fixture.id,
        homeGoals: callH,
        awayGoals: callA,
      });
    },
    onSuccess: () => {
      setError(null);
      setMessage("Call locked in. It scores itself when the match finishes and the feed refreshes.");
      void queryClient.invalidateQueries({ queryKey: ["board"] });
    },
    onError: (e) => {
      setMessage(null);
      setError(e instanceof Error ? e.message : "Your call did not save. Try again.");
    },
  });
  const remove = useMutation({
    mutationFn: async (pickId: number) => api.deletePick({ pickId }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["board"] }),
    onError: (e) => setError(e instanceof Error ? e.message : "That call could not be removed."),
  });

  const profile = board.game.profile;
  const myOpenForSelected = selected
    ? board.game.picks.find((p) => p.fixtureId === selected.fixture.id && p.status === "open")
    : undefined;

  return (
    <section id="game" className="mx-auto w-full max-w-[1180px] px-4 pt-14">
      <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
        <div>
          <p className="mono-tag" style={{ color: "var(--accent-soft)", fontSize: 11 }}>
            — Prediction game
          </p>
          <h2
            className="font-display"
            style={{ fontSize: "clamp(28px,5vw,42px)", fontWeight: 900, letterSpacing: "-0.02em" }}
          >
            Reckon you can <span style={{ color: "var(--accent-soft)" }}>outcall the model?</span>
          </h2>
          <p style={{ color: "var(--dim)", marginTop: 12, lineHeight: 1.55, maxWidth: 480 }}>
            Call the exact score of any match on the board. Your call is scored against the
            real full-time score when the feed refreshes — and the model&rsquo;s own call is
            scored on the same matches, so the table never lies. Free to play, no money in,
            ever.
          </p>
          <div
            className="mt-5 grid grid-cols-4 overflow-hidden"
            style={{ borderRadius: 14, background: "#0d0618", border: "1px solid var(--border)" }}
          >
            {[
              ["5", "Exact score"],
              ["3", "Goal difference"],
              ["2", "Right result"],
              ["×2", "Against the model"],
            ].map(([big, label]) => (
              <div key={label} style={{ padding: "14px 8px", textAlign: "center" }}>
                <p className="font-display" style={{ fontWeight: 900, fontSize: 24, color: "var(--green)" }}>
                  {big}
                </p>
                <p className="mono-tag" style={{ fontSize: 9, color: "var(--dim)" }}>
                  {label}
                </p>
              </div>
            ))}
          </div>
          <p style={{ color: "var(--dim)", fontSize: 13, marginTop: 12 }}>
            10 coins banked for every point you score.
          </p>
          <div className="mt-5">
            <NameForm key={board.game.playerName} current={board.game.playerName} />
          </div>
        </div>

        {/* Player card */}
        <div
          style={{
            background: "linear-gradient(160deg,#1b1030,#0d0618)",
            border: "1px solid var(--border)",
            borderRadius: 20,
            padding: "20px",
            boxShadow: "0 24px 50px rgba(0,0,0,0.45)",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="mono-tag" style={{ fontSize: 10, color: "var(--dim)" }}>
                Your player card
              </p>
              <p className="font-display" style={{ fontWeight: 900, fontSize: 24, marginTop: 6 }}>
                {board.game.playerName}
              </p>
              <p style={{ color: "var(--gold-soft)", fontSize: 13, fontWeight: 700 }}>
                Level {profile.level}
                {profile.settled === 0 ? " · First call still to come" : ""}
              </p>
            </div>
            <div style={{ textAlign: "center" }}>
              <p className="font-display" style={{ fontWeight: 900, fontSize: 52, lineHeight: 1, color: "var(--gold)" }}>
                {profile.rating ?? "—"}
              </p>
              <p className="mono-tag" style={{ fontSize: 9, color: "var(--dim)" }}>
                Rating
              </p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-4 gap-2 text-center">
            {[
              [String(profile.points), "Points"],
              [String(profile.coins), "Coins"],
              [String(profile.exacts), "Exact scores"],
              [String(profile.settled), "Calls settled"],
            ].map(([v, l]) => (
              <div
                key={l}
                style={{ background: "rgba(255,255,255,0.05)", borderRadius: 10, padding: "10px 4px" }}
              >
                <p className="font-display" style={{ fontWeight: 800, fontSize: 18 }}>
                  {v}
                </p>
                <p className="mono-tag" style={{ fontSize: 8.5, color: "var(--dim)" }}>
                  {l}
                </p>
              </div>
            ))}
          </div>

          <div style={{ borderTop: "1px solid var(--border)", marginTop: 16, paddingTop: 14 }}>
            <p className="mono-tag" style={{ fontSize: 10, color: "var(--dim)" }}>
              Leaderboard · settled calls only
            </p>
            {board.game.leaderboard.length === 0 ? (
              <p style={{ color: "var(--dim)", fontSize: 13, marginTop: 8 }}>
                Nobody has a settled call yet. Make a call below, and once the match
                finishes, you and the DD Model both appear here with real points.
              </p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {board.game.leaderboard.map((row, i) => (
                  <li
                    key={row.name}
                    className="flex items-center gap-3"
                    style={{
                      background: row.isYou ? "rgba(138,63,252,0.18)" : "rgba(255,255,255,0.04)",
                      borderRadius: 10,
                      padding: "9px 12px",
                    }}
                  >
                    <span className="font-display" style={{ fontWeight: 900, width: 18 }}>
                      {i + 1}
                    </span>
                    <span style={{ fontWeight: 700, flex: 1 }}>
                      {row.name}
                      {row.isModel ? (
                        <span style={{ color: "var(--dim)", fontWeight: 400, fontSize: 12 }}>
                          {" "}· plays the matches you call
                        </span>
                      ) : null}
                    </span>
                    <span style={{ fontSize: 12, color: "var(--dim)" }}>{row.exacts} exact</span>
                    <span className="font-display" style={{ fontWeight: 800 }}>
                      {row.points} pts
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Call widget */}
      <div
        style={{
          marginTop: 22,
          background: "rgba(255,255,255,0.04)",
          border: "1px solid var(--border)",
          borderRadius: 16,
          padding: "18px",
        }}
      >
        <h3 className="font-display" style={{ fontWeight: 800, fontSize: 19 }}>
          Call the score
        </h3>
        {candidates.length === 0 ? (
          <p style={{ color: "var(--dim)", marginTop: 8 }}>
            No upcoming matches with a model call right now, so there is nothing to call.
            Check back after the next refresh.
          </p>
        ) : selected ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <label htmlFor="game-fixture" style={{ fontSize: 13, color: "var(--dim)" }}>
                Match
              </label>
              <select
                id="game-fixture"
                value={selected.fixture.id}
                onChange={(e) => setSelectedId(e.target.value)}
                style={{
                  background: "#1c0a34",
                  color: "#fff",
                  border: "1px solid var(--border)",
                  borderRadius: 10,
                  padding: "9px 12px",
                  fontSize: 14,
                  maxWidth: "100%",
                }}
              >
                {candidates.map(({ league, fixture }) => (
                  <option key={fixture.id} value={fixture.id}>
                    {fmtTime(fixture.kickoff)} — {fixture.home.name} v {fixture.away.name} ({league.name})
                  </option>
                ))}
              </select>
            </div>
            <p style={{ color: "var(--dim)", fontSize: 13, marginTop: 10 }}>
              The model says{" "}
              <strong style={{ color: "#fff" }}>
                {selected.fixture.prediction?.scoreHome}–{selected.fixture.prediction?.scoreAway}{" "}
                {selected.fixture.home.name}
              </strong>{" "}
              ({pickText(selected.fixture.prediction as NonNullable<Fixture["prediction"]>)}).
              {myOpenForSelected
                ? ` Your current call is ${myOpenForSelected.callHome}–${myOpenForSelected.callAway} — saving below replaces it.`
                : " Set your scoreline and lock it in."}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-3">
                <TeamBadge logo={selected.fixture.home.logo} name={selected.fixture.home.name} size={30} />
                <span style={{ fontWeight: 700, maxWidth: 130 }}>{selected.fixture.home.name}</span>
                <Stepper label={selected.fixture.home.name} value={callH} onChange={setCallH} />
              </div>
              <span className="font-display" style={{ fontWeight: 900, fontSize: 20 }}>
                –
              </span>
              <div className="flex items-center gap-3">
                <Stepper label={selected.fixture.away.name} value={callA} onChange={setCallA} />
                <span style={{ fontWeight: 700, maxWidth: 130 }}>{selected.fixture.away.name}</span>
                <TeamBadge logo={selected.fixture.away.logo} name={selected.fixture.away.name} size={30} />
              </div>
              <button
                type="button"
                disabled={submit.isPending}
                onClick={() => submit.mutate()}
                style={{
                  background: "var(--gold)",
                  color: "#241300",
                  border: 0,
                  borderRadius: 12,
                  padding: "11px 20px",
                  fontWeight: 800,
                  fontSize: 14,
                  cursor: "pointer",
                  marginLeft: "auto",
                }}
              >
                {submit.isPending ? "Saving…" : "Lock in my call"}
              </button>
            </div>
            {message ? (
              <p style={{ color: "var(--green)", fontSize: 13, marginTop: 10 }}>{message}</p>
            ) : null}
            {error ? (
              <p role="alert" style={{ color: "var(--red)", fontSize: 13, marginTop: 10 }}>
                {error}
              </p>
            ) : null}
          </>
        ) : null}

        {board.game.picks.length > 0 ? (
          <div style={{ borderTop: "1px solid var(--border)", marginTop: 16, paddingTop: 12 }}>
            <p className="mono-tag" style={{ fontSize: 10, color: "var(--dim)" }}>
              Your calls
            </p>
            <ul className="mt-2 flex flex-col gap-2">
              {board.game.picks.map((pick) => (
                <li
                  key={pick.id}
                  className="flex flex-wrap items-center gap-3"
                  style={{ fontSize: 13 }}
                >
                  <span style={{ fontWeight: 600, flex: "1 1 200px" }}>
                    {pick.homeTeam} v {pick.awayTeam}
                    <span style={{ color: "var(--dim)", fontWeight: 400 }}>
                      {" "}· {pick.leagueName} · {fmtTime(pick.kickoff)}
                    </span>
                  </span>
                  <span>
                    You: <strong>{pick.callHome}–{pick.callAway}</strong> · Model:{" "}
                    {pick.modelHome}–{pick.modelAway}
                  </span>
                  {pick.status === "settled" ? (
                    <span style={{ color: "var(--gold-soft)", fontWeight: 700 }}>
                      Finished {pick.actualHome}–{pick.actualAway} · {pick.points ?? 0} pts ·{" "}
                      {pick.coins ?? 0} coins
                    </span>
                  ) : (
                    <>
                      <span style={{ color: "var(--dim)" }}>Waiting for kick-off</span>
                      <button
                        type="button"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(pick.id)}
                        aria-label={`Remove your call on ${pick.homeTeam} versus ${pick.awayTeam}`}
                        style={{
                          background: "transparent",
                          color: "var(--red)",
                          border: 0,
                          fontWeight: 600,
                          cursor: "pointer",
                          padding: "6px 8px",
                        }}
                      >
                        Remove
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Title race                                                          */
/* ------------------------------------------------------------------ */

function FormChips({ form }: { form: string | null }) {
  if (!form) return <span style={{ color: "var(--ink-mut)" }}>—</span>;
  return (
    <span className="flex gap-1">
      {form
        .toUpperCase()
        .replace(/[^WDL]/g, "")
        .split("")
        .map((ch, i) => (
          <span
            key={i}
            aria-hidden="true"
            style={{
              width: 18,
              height: 18,
              borderRadius: 5,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 10,
              fontWeight: 800,
              color: "#fff",
              background: ch === "W" ? "#2f7d1f" : ch === "D" ? "#8d86a8" : "#b3354a",
            }}
          >
            {ch}
          </span>
        ))}
    </span>
  );
}

export function TitleRace({ board }: { board: Board }) {
  const rows = board.feed?.titleRace ?? [];
  if (rows.length === 0) return null;
  return (
    <section id="title-race" className="mx-auto w-full max-w-[1180px] px-4 pt-14">
      <SectionHead
        kicker="The real table"
        title="Title Race — As It Stands"
        right="Straight from the Premier League table on ESPN. No simulations, no made-up percentages — just the race as it is."
      />
      <div
        className="mt-5 overflow-x-auto"
        style={{ background: "var(--surface)", color: "var(--ink)", borderRadius: 16 }}
      >
        <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
          <thead>
            <tr style={{ textAlign: "left", fontSize: 11, color: "var(--ink-mut)" }}>
              <th style={{ padding: "12px 14px" }}>#</th>
              <th style={{ padding: "12px 6px" }}>Team</th>
              <th style={{ padding: "12px 6px" }}>Played</th>
              <th style={{ padding: "12px 6px" }}>GD</th>
              <th style={{ padding: "12px 6px" }}>Points</th>
              <th style={{ padding: "12px 14px" }}>Last 5</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.team} style={{ borderTop: "1px solid #e7e2f5" }}>
                <td style={{ padding: "10px 14px", fontWeight: 700 }}>{r.rank}</td>
                <td style={{ padding: "10px 6px" }}>
                  <span className="flex items-center gap-2" style={{ fontWeight: 700 }}>
                    <TeamBadge logo={r.logo} name={r.team} size={26} />
                    {r.team}
                  </span>
                </td>
                <td style={{ padding: "10px 6px" }}>{r.played}</td>
                <td style={{ padding: "10px 6px" }}>
                  {r.goalDifference > 0 ? `+${r.goalDifference}` : r.goalDifference}
                </td>
                <td style={{ padding: "10px 6px", fontWeight: 800 }}>{r.points}</td>
                <td style={{ padding: "10px 14px" }}>
                  <FormChips form={r.form} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Fixtures by day                                                     */
/* ------------------------------------------------------------------ */

function FixtureRow({ fixture }: { fixture: Fixture }) {
  const p = fixture.prediction;
  const live = LIVE.has(fixture.statusShort);
  const fin = FINAL.has(fixture.statusShort);
  return (
    <li
      style={{
        background: "var(--surface)",
        color: "var(--ink)",
        borderRadius: 12,
        padding: "11px 14px",
      }}
      className="flex items-center gap-3"
    >
      <span
        style={{ width: 52, flex: "none", fontSize: 12, color: "var(--ink-mut)", fontWeight: 600 }}
      >
        {live ? (
          <span style={{ color: "#b3354a", fontWeight: 800 }}>
            <span className="live-dot" style={{ display: "inline-block", width: 7, height: 7, borderRadius: 99, background: "#e5484d", marginRight: 4 }} />
            {fixture.elapsed !== null ? `${fixture.elapsed}′` : "Live"}
          </span>
        ) : fin ? (
          "Full time"
        ) : (
          fmtTime(fixture.kickoff)
        )}
      </span>
      <span className="flex items-center gap-2" style={{ flex: 1, minWidth: 0 }}>
        <TeamBadge logo={fixture.home.logo} name={fixture.home.name} size={24} />
        <span style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {fixture.home.name}
        </span>
      </span>
      <span
        className="font-display"
        style={{ fontWeight: 800, fontSize: 15, minWidth: 44, textAlign: "center" }}
      >
        {fixture.homeGoals !== null && fixture.awayGoals !== null
          ? `${fixture.homeGoals} – ${fixture.awayGoals}`
          : "v"}
      </span>
      <span className="flex items-center gap-2" style={{ flex: 1, minWidth: 0, justifyContent: "flex-end" }}>
        <span style={{ fontWeight: 600, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "right" }}>
          {fixture.away.name}
        </span>
        <TeamBadge logo={fixture.away.logo} name={fixture.away.name} size={24} />
      </span>
      {p && fixture.statusShort === "NS" ? (
        <span
          className="mono-tag"
          style={{
            flex: "none",
            fontSize: 9,
            background: "#e3f3d8",
            color: "#2f7d1f",
            padding: "4px 7px",
            borderRadius: 99,
            fontWeight: 700,
          }}
        >
          Model read
        </span>
      ) : null}
    </li>
  );
}

export function FixturesByDay({ board }: { board: Board }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const days = board.feed?.days ?? [];
  return (
    <section id="matches" className="mx-auto w-full max-w-[1180px] px-4 pt-14">
      <SectionHead
        kicker="Upcoming matches"
        title="Every Fixture, Already Read"
        right="Real fixtures from ESPN across every covered league and cup, Champions League first. Only competitions with a game that day are listed — open the full list to see them all."
      />
      {days.map((day) => {
        const total = day.leagues.reduce((s, l) => s + l.fixtures.length, 0);
        const isOpen = expanded[day.date] ?? false;
        let shown = 0;
        const LIMIT = 14;
        return (
          <div key={day.date} className="mt-8">
            <h3 className="mono-tag" style={{ fontSize: 13, color: "var(--text)" }}>
              — {fmtDayLong(day.date)}{" "}
              <span style={{ color: "var(--dim)", letterSpacing: 0 }}>
                ({total} {total === 1 ? "match" : "matches"})
              </span>
            </h3>
            {total === 0 ? (
              <p style={{ color: "var(--dim)", marginTop: 10, fontSize: 14 }}>
                No fixtures in the covered leagues on this day.
              </p>
            ) : (
              <>
                {day.leagues.map((league) => {
                  const rows: Fixture[] = [];
                  for (const fx of league.fixtures) {
                    if (isOpen || shown < LIMIT) {
                      rows.push(fx);
                      shown++;
                    }
                  }
                  if (rows.length === 0) return null;
                  return (
                    <div key={league.slug} className="mt-4">
                      <p className="mono-tag" style={{ fontSize: 10, color: "var(--accent-soft)" }}>
                        {league.name}
                      </p>
                      <ul className="mt-2 flex flex-col gap-2">
                        {rows.map((fx) => (
                          <FixtureRow key={fx.id} fixture={fx} />
                        ))}
                      </ul>
                    </div>
                  );
                })}
                {total > LIMIT ? (
                  <button
                    type="button"
                    onClick={() =>
                      setExpanded((s) => ({ ...s, [day.date]: !isOpen }))
                    }
                    aria-expanded={isOpen}
                    style={{
                      background: "transparent",
                      border: 0,
                      color: "var(--accent-soft)",
                      fontWeight: 700,
                      fontSize: 14,
                      cursor: "pointer",
                      padding: "10px 4px",
                    }}
                  >
                    {isOpen ? "Show fewer matches" : `Show all ${total} matches`}
                  </button>
                ) : null}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* How it works, premium, footer                                       */
/* ------------------------------------------------------------------ */

export function HowItWorks() {
  const steps: Array<[string, string]> = [
    [
      "Where the fixtures come from",
      "Every fixture and score comes from ESPN's public football data — the same feed behind the main DD Sports Hub — covering the Champions League, Europa League and Conference League, the big European leagues and their second tiers, the Dutch, Portuguese, Turkish, Belgian, Austrian, Swiss, Greek, Danish, Swedish and Norwegian leagues, Scotland, the Czech First League, the Saudi Pro League, MLS, Liga MX, the South American leagues and the big domestic cups (FA Cup, Copa del Rey, Coppa Italia, DFB-Pokal, Coupe de France, KNVB Beker and more). The page refreshes every morning and whenever you tap Refresh, and it always shows when the data was last updated.",
    ],
    [
      "What the stats engine does",
      "For each match, the engine reads both teams' recent form, their season record (wins, draws, losses) and, where the league has a table, their position and goals scored and conceded. It turns those numbers into home / draw / away percentages and the single most likely correct score. If a match has none of that data behind it, the engine stays quiet — no prediction is better than an invented one.",
    ],
    [
      "What the AI does",
      "There is no AI picking winners here. The stats engine works out the numbers first, then writes one short reason for the pick in plain words, using only those numbers. That is why every reason is labelled a model read from the stats.",
    ],
    [
      "Why it works for every visitor",
      "Everything on this page runs in your own browser: fixtures come straight from ESPN, the stats engine runs here too, and your record is saved on your own device. There is no server to go down and no Mac to leave on — every visitor gets the same stats-engine reads, and each visitor builds their own record.",
    ],
    [
      "Where the accuracy numbers come from",
      "The computer does the picking and the counting. At every refresh it logs its own picks — the Tip of the Day, the day's top predictions and the Acca of the Day — and settles each one from the real full-time score: landed, lost or void for tips, win or lose for the acca. Your hit rate, landed count, streak and acca record are counted from those settled computer picks and nothing else. You can add a tip of your own as an optional extra — it is marked as added by you — but you never have to. The prediction game works the same way: your points, coins and the leaderboard come only from calls actually made and settled on this page.",
    ],
  ];
  return (
    <section id="how" className="mx-auto w-full max-w-[1180px] px-4 pt-14">
      <SectionHead kicker="Plain and simple" title="How This Works" />
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {steps.map(([title, body], i) => (
          <article
            key={title}
            style={{
              background: "rgba(255,255,255,0.04)",
              border: "1px solid var(--border)",
              borderRadius: 16,
              padding: "18px",
              gridColumn: i === steps.length - 1 ? "1 / -1" : undefined,
            }}
          >
            <p className="font-display" style={{ fontWeight: 800, fontSize: 17 }}>
              <span style={{ color: "var(--gold)" }}>{i + 1}. </span>
              {title}
            </p>
            <p style={{ color: "var(--dim)", lineHeight: 1.6, marginTop: 8, fontSize: 14.5 }}>
              {body}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function Premium() {
  return (
    <section id="premium" className="mx-auto w-full max-w-[1180px] px-4 pt-14">
      <div
        style={{
          background: "linear-gradient(120deg,#2a0a4e,#4c1d95)",
          border: "1px solid var(--border)",
          borderRadius: 20,
          padding: "26px",
        }}
        className="flex flex-wrap items-center gap-5"
      >
        <div style={{ flex: "1 1 320px" }}>
          <p className="mono-tag" style={{ fontSize: 11, color: "var(--gold-soft)" }}>
            DD Premium
          </p>
          <h2 className="font-display" style={{ fontWeight: 900, fontSize: 28, marginTop: 6 }}>
            Premium is on its way
          </h2>
          <p style={{ color: "#e6dcff", lineHeight: 1.55, marginTop: 8, maxWidth: 560 }}>
            Everything on this page is free while the Hub grows: every prediction, the game,
            your full record. A premium tier with extra reads and private leagues is planned
            for later — no prices and no checkout until it is real.
          </p>
        </div>
        <button
          type="button"
          disabled
          aria-disabled="true"
          style={{
            background: "rgba(255,255,255,0.14)",
            color: "#e6dcff",
            border: "1px solid rgba(255,255,255,0.3)",
            borderRadius: 12,
            padding: "12px 22px",
            fontWeight: 700,
            cursor: "not-allowed",
          }}
        >
          Coming soon
        </button>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Acca of the Day                                                     */
/* ------------------------------------------------------------------ */

function accaStatusStyle(status: Acca["status"]): { bg: string; fg: string; label: string } {
  if (status === "win") return { bg: "#2f7d1f", fg: "#fff", label: "WINNER — every leg landed" };
  if (status === "lose") return { bg: "#b3354a", fg: "#fff", label: "LOST — one leg let it down" };
  return { bg: "var(--gold)", fg: "#241300", label: "PENDING — still running" };
}

function legResultChip(leg: AccaLeg) {
  if (leg.result === "won")
    return { bg: "#2f7d1f", fg: "#fff", label: "Won ✓" };
  if (leg.result === "lost")
    return { bg: "#b3354a", fg: "#fff", label: "Lost ✗" };
  return { bg: "rgba(255,255,255,0.12)", fg: "#e6dcff", label: "To play" };
}

function AccaLegRow({
  leg,
  logoFor,
}: {
  leg: AccaLeg;
  logoFor: (fixtureId: string, team: string) => string | null;
}) {
  const chip = legResultChip(leg);
  const isHomePick = leg.pickTeam === leg.homeTeam;
  return (
    <li
      style={{
        background: "rgba(255,255,255,0.05)",
        border: "1px solid var(--border)",
        borderRadius: 12,
        padding: "12px 14px",
      }}
      className="flex flex-wrap items-center gap-3"
    >
      <TeamBadge logo={logoFor(leg.fixtureId, leg.pickTeam)} name={leg.pickTeam} size={36} />
      <div style={{ flex: "1 1 210px", minWidth: 0 }}>
        <p style={{ fontWeight: 800, fontSize: 15 }}>
          {leg.pickTeam} <span style={{ color: "var(--gold-soft)", fontWeight: 700 }}>to win</span>
          <span
            className="font-display"
            style={{ fontWeight: 900, color: "var(--gold)", marginLeft: 8 }}
          >
            {leg.pct}%
          </span>
        </p>
        <p style={{ fontSize: 12.5, color: "var(--dim)", marginTop: 2 }}>
          {leg.homeTeam} v {leg.awayTeam} · {leg.leagueName} · kick-off {fmtTime(leg.kickoff)}
          {isHomePick ? " · home pick" : " · away pick"}
        </p>
      </div>
      {leg.actualHome !== null && leg.actualAway !== null ? (
        <span style={{ fontSize: 13, color: "var(--dim)" }}>
          Full time{" "}
          <strong style={{ color: "#fff" }}>
            {leg.actualHome}–{leg.actualAway}
          </strong>
        </span>
      ) : null}
      <span
        className="mono-tag"
        style={{
          fontSize: 10,
          fontWeight: 700,
          padding: "5px 10px",
          borderRadius: 99,
          background: chip.bg,
          color: chip.fg,
        }}
      >
        {chip.label}
      </span>
    </li>
  );
}

export function AccaSection({ board }: { board: Board }) {
  const acca = board.acca.today;
  const past = board.acca.past;
  const logoFor = useMemo(() => {
    const map = new Map<string, Map<string, string | null>>();
    for (const day of board.feed?.days ?? []) {
      for (const league of day.leagues) {
        for (const fixture of league.fixtures) {
          map.set(
            fixture.id,
            new Map([
              [fixture.home.name, fixture.home.logo],
              [fixture.away.name, fixture.away.logo],
            ]),
          );
        }
      }
    }
    return (fixtureId: string, team: string) => map.get(fixtureId)?.get(team) ?? null;
  }, [board.feed]);

  return (
    <section id="acca" className="mx-auto w-full max-w-[1180px] px-4 pt-12">
      <SectionHead
        kicker="Acca of the Day"
        title="One Acca — Every Leg Must Win"
        right="Picked by the computer — no need to log anything, it tracks itself. Built from the stats engine's strongest win picks for today. All legs must win — one loss loses the whole acca. No draws, ever."
      />
      <p style={{ color: "var(--dim)", fontSize: 13.5, marginTop: 14 }}>
        Acca record so far:{" "}
        <strong style={{ color: "#a5d68a" }}>{board.acca.record.won} won</strong> ·{" "}
        <strong style={{ color: "#ff8fa0" }}>{board.acca.record.lost} lost</strong>
        {board.acca.record.pending > 0
          ? ` · ${board.acca.record.pending} still running`
          : ""}
        {" "}— counted automatically from the settled accumulators below.
      </p>
      {acca ? (
        <div
          style={{
            marginTop: 20,
            background: "linear-gradient(160deg,#1d1433,#120a24)",
            border: "1px solid var(--border)",
            borderRadius: 18,
            padding: "18px",
            boxShadow: "0 24px 50px rgba(0,0,0,0.5)",
          }}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span
              className="mono-tag"
              style={{
                fontSize: 10.5,
                fontWeight: 700,
                padding: "7px 12px",
                borderRadius: 99,
                background: accaStatusStyle(acca.status).bg,
                color: accaStatusStyle(acca.status).fg,
              }}
            >
              {accaStatusStyle(acca.status).label}
            </span>
            <span style={{ color: "var(--dim)", fontSize: 13 }}>
              {acca.legs.length} {acca.legs.length === 1 ? "leg" : "legs"} ·{" "}
              {fmtDayLong(acca.day)}
            </span>
            <span style={{ marginLeft: "auto", textAlign: "right" }}>
              <span
                className="font-display"
                style={{ fontWeight: 900, fontSize: 30, color: "var(--gold)" }}
              >
                {acca.combinedPct}%
              </span>
              <span
                className="mono-tag"
                style={{ display: "block", fontSize: 9, color: "var(--dim)" }}
              >
                Combined chance — all legs together
              </span>
            </span>
          </div>
          <ul className="mt-4 flex flex-col gap-2">
            {acca.legs.map((leg) => (
              <AccaLegRow key={leg.id} leg={leg} logoFor={logoFor} />
            ))}
          </ul>
          <p style={{ color: "var(--dim)", fontSize: 13, lineHeight: 1.55, marginTop: 14 }}>
            How the result works: <strong style={{ color: "#fff" }}>WIN</strong> only if
            every leg wins. <strong style={{ color: "#fff" }}>LOSE</strong> the moment any
            one leg loses — the rest do not matter.{" "}
            <strong style={{ color: "#fff" }}>PENDING</strong> until every leg has finished.
            Each leg is settled from the real full-time score when the feed refreshes, and
            the combined chance is the legs&rsquo; percentages multiplied together (
            {acca.legs.map((l) => `${l.pct}%`).join(" × ")} = {acca.combinedPct}%).
          </p>
        </div>
      ) : (
        <p style={{ color: "var(--dim)", marginTop: 18, lineHeight: 1.55, maxWidth: 640 }}>
          No acca built yet today. The acca is made at refresh time from the engine&rsquo;s
          strongest win picks — if today&rsquo;s fixtures have no strong home or away win
          read, no acca is forced. Tap Refresh at the top and today&rsquo;s acca will be
          built from the real fixtures.
        </p>
      )}

      {past.length > 0 ? (
        <div style={{ marginTop: 26 }}>
          <h3 className="mono-tag" style={{ fontSize: 12, color: "var(--text)" }}>
            — Past accumulators
          </h3>
          <ul className="mt-3 flex flex-col gap-2">
            {past.map((p) => {
              const st = accaStatusStyle(p.status);
              return (
                <li
                  key={p.id}
                  style={{
                    background: "rgba(255,255,255,0.04)",
                    border: "1px solid var(--border)",
                    borderRadius: 12,
                    padding: "12px 14px",
                  }}
                  className="flex flex-wrap items-center gap-3"
                >
                  <span
                    className="mono-tag"
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      padding: "5px 10px",
                      borderRadius: 99,
                      background: st.bg,
                      color: st.fg,
                    }}
                  >
                    {p.status === "win" ? "WIN" : p.status === "lose" ? "LOSE" : "PENDING"}
                  </span>
                  <span style={{ fontWeight: 700, fontSize: 14, flex: "1 1 220px" }}>
                    {fmtDayLong(p.day)}
                    <span style={{ color: "var(--dim)", fontWeight: 400, fontSize: 12.5 }}>
                      {" "}· {p.legs.map((l) => l.pickTeam).join(", ")}
                    </span>
                  </span>
                  <span style={{ fontSize: 12.5, color: "var(--dim)" }}>
                    {p.legs.filter((l) => l.result === "won").length}/{p.legs.length} legs won
                  </span>
                  <span className="font-display" style={{ fontWeight: 800, color: "var(--gold)" }}>
                    {p.combinedPct}%
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

export function Footer() {
  return (
    <footer
      style={{ borderTop: "1px solid var(--border)", marginTop: 56 }}
      className="mx-auto w-full max-w-[1180px] px-4 py-10"
    >
      <div className="flex flex-wrap gap-8 justify-between">
        <div style={{ maxWidth: 340 }}>
          <p className="font-display" style={{ fontWeight: 900, fontSize: 18 }}>
            DD Sports Hub
          </p>
          <p style={{ color: "var(--dim)", fontSize: 13, lineHeight: 1.6, marginTop: 6 }}>
            Football predictions with the working shown. The stats engine makes the reads,
            the computer logs and settles its own picks — and every result is counted in
            the open. QTA: question yourself, test yourself, analyse yourself.
          </p>
        </div>
        <div>
          <p className="mono-tag" style={{ fontSize: 10, color: "var(--dim)" }}>
            Competitions
          </p>
          <ul style={{ fontSize: 13, color: "var(--dim)", lineHeight: 2, marginTop: 8 }}>
            {FEATURED.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="mono-tag" style={{ fontSize: 10, color: "var(--dim)" }}>
            On this page
          </p>
          <ul style={{ fontSize: 13, lineHeight: 2, marginTop: 8 }}>
            {[
              ["#tip", "Tip of the Day"],
              ["#correct-score", "Correct Score Calls"],
              ["#predictions", "Today's Predictions"],
              ["#game", "Prediction Game"],
              ["#how", "How This Works"],
            ].map(([href, label]) => (
              <li key={href}>
                <a href={href} style={{ color: "var(--dim)", textDecoration: "none" }}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p style={{ color: "var(--dim)", fontSize: 12, marginTop: 28, lineHeight: 1.6 }}>
        Fixtures and scores from ESPN, refreshed daily. Predictions are the model&rsquo;s
        opinion, shared for entertainment — never bet more than you can afford to lose.
      </p>
      <p className="mono-tag" style={{ fontSize: 10, color: "var(--dim)", marginTop: 10 }}>
        © 2026 DD Sports Hub · Dan&rsquo;s Footy Tips UK · QTA · Question · Test · Analyse
      </p>
    </footer>
  );
}

export function topPickPct(fixture: Fixture): number {
  const p = fixture.prediction;
  return p ? pickPct(p) : 0;
}
