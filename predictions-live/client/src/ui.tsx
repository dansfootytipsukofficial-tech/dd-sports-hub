import { useState } from "react";
import type { ApiResponse } from "./api";
import type { api } from "./api";

export type Board = ApiResponse<typeof api, "getBoard">;
export type Feed = NonNullable<Board["feed"]>;
export type DayBoard = Feed["days"][number];
export type LeagueBoard = DayBoard["leagues"][number];
export type Fixture = LeagueBoard["fixtures"][number];
export type Prediction = NonNullable<Fixture["prediction"]>;
export type Acca = NonNullable<Board["acca"]["today"]>;
export type AccaLeg = Acca["legs"][number];

export const LIVE = new Set(["1H", "2H", "HT", "ET"]);
export const FINAL = new Set(["FT", "AET", "PEN"]);

// The eight featured leagues, in the Hub's order. Headline sections
// (Tip of the Day, correct scores, top predictions, ticker) draw from
// these; the full ESPN feed still powers the fixtures-by-day list and
// the prediction game.
export const FEATURED_SLUGS = new Set([
  "uefa.champions",
  "eng.1",
  "esp.1",
  "ita.1",
  "fra.1",
  "ger.1",
  "sco.1",
  "cze.1",
]);

export function fmtTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function fmtDayLong(day: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date(`${day}T12:00:00Z`));
  } catch {
    return day;
  }
}

export function fmtStamp(iso: string | null): string {
  if (!iso) return "never";
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/London",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function pickPct(p: Prediction): number {
  return p.pick === "home" ? p.homePct : p.pick === "away" ? p.awayPct : p.drawPct;
}

export function pickText(p: Prediction): string {
  return p.pick === "draw" ? `Draw · ${p.drawPct}%` : `${p.pickTeam} win · ${pickPct(p)}%`;
}

function initials(name: string): string {
  const words = name.replace(/[^a-zA-ZÀ-ÿ ]/g, "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return (words[0] ?? "?").slice(0, 2).toUpperCase();
  return ((words[0]?.[0] ?? "") + (words[words.length - 1]?.[0] ?? "")).toUpperCase();
}

export function TeamBadge({
  logo,
  name,
  size = 34,
}: {
  logo: string | null;
  name: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  if (logo && !failed) {
    return (
      <img
        src={logo}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setFailed(true)}
        style={{ width: size, height: size, objectFit: "contain", flex: "none" }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: "none",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 9,
        background: "linear-gradient(145deg,#3b1470,#1c0a34)",
        color: "#ffd97a",
        fontFamily: "var(--font-display)",
        fontWeight: 800,
        fontSize: Math.max(10, size * 0.34),
        border: "1px solid rgba(183,139,255,.35)",
      }}
    >
      {initials(name)}
    </span>
  );
}

export function ProbBar({ p, height = 8 }: { p: Prediction; height?: number }) {
  return (
    <div
      aria-hidden="true"
      style={{
        display: "flex",
        height,
        borderRadius: 99,
        overflow: "hidden",
        background: "#e7e2f5",
      }}
    >
      <div style={{ width: `${p.homePct}%`, background: "#8a3ffc" }} />
      <div style={{ width: `${p.drawPct}%`, background: "#c9c2dd" }} />
      <div style={{ width: `${p.awayPct}%`, background: "#1f9d8f" }} />
    </div>
  );
}

export function ConfidenceChip({ level }: { level: Prediction["confidence"] }) {
  const styles: Record<Prediction["confidence"], { bg: string; fg: string }> = {
    High: { bg: "#e3f3d8", fg: "#2f7d1f" },
    Medium: { bg: "#e6e0fb", fg: "#5b21b6" },
    Low: { bg: "#eceaf2", fg: "#6d6790" },
  };
  const s = styles[level];
  return (
    <span
      className="mono-tag"
      style={{
        background: s.bg,
        color: s.fg,
        fontSize: 10,
        padding: "3px 8px",
        borderRadius: 99,
        fontWeight: 700,
      }}
    >
      {level}
    </span>
  );
}

export function SectionHead({
  kicker,
  title,
  right,
}: {
  kicker: string;
  title: string;
  right?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div>
        <p className="mono-tag" style={{ color: "var(--accent-soft)", fontSize: 11 }}>
          — {kicker}
        </p>
        <h2
          className="font-display"
          style={{ fontSize: "clamp(26px,4.5vw,38px)", fontWeight: 900, letterSpacing: "-0.02em" }}
        >
          {title}
        </h2>
      </div>
      {right ? (
        <p style={{ color: "var(--dim)", fontSize: 13 }} className="max-w-[300px]">
          {right}
        </p>
      ) : null}
    </div>
  );
}
