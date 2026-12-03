# DD Sports Hub Predictions Live — public static version

A standalone static web app. It runs entirely in the visitor's browser —
there is no server, no database and no API key.

## How it works

- **Data:** fixtures, scores and league tables come straight from ESPN's
  public APIs (`site.api.espn.com`), fetched in the browser at refresh
  time with a plain `fetch()` and no custom headers. (A custom
  `User-Agent` header would trigger a preflight that ESPN rejects; a
  simple GET gets `Access-Control-Allow-Origin: *`.) 56 leagues and cups
  are covered, Champions League first, no Japanese, Indian or Thai
  leagues. See `DATA-PLAN.md` for the league list and the ESPN endpoints.
- **Predictions:** a stats engine in `client/src/engine.ts` turns each
  team's recent form, season record and league position into home / draw /
  away percentages and a most likely correct score (Poisson, home edge
  1.16). A match with no form, record or table data behind it gets no
  prediction — nothing is invented.
- **Reasons:** every prediction's reason is written by the stats engine's
  own plain template, from the same numbers. There is no AI reason writer
  in this version, and no local Ollama / "Connect my Mac" — the public
  site must not probe a visitor's localhost.
- **The record tracks itself:** at every refresh the computer logs its
  own picks (each day's Tip of the Day plus the day's top 8 reads) as
  tracked tips and settles every pending tip, game pick and Acca of the
  Day leg from the real full-time scores. One Acca of the Day per day,
  built from the highest-confidence home/away win picks (max 4 legs,
  combined chance = the legs' percentages multiplied together).
- **Your record is yours:** snapshots, tips, game picks, accumulators and
  your player name are stored in that visitor's own browser localStorage
  (key `dd-predictions-v1`). Each visitor builds their own record on
  their own device from the same computer picks — there is no shared
  server record. If ESPN fails completely, the page shows the last saved
  snapshot and labels it stale/cache.
- **Premium:** coming soon. No prices, no checkout.

## Develop

```sh
bun install     # install dependencies
bun run typecheck
bun run build   # bundles client/index.html -> dist/ (relative ./assets/ paths)
```

Serve `dist/` from any static host. It works under a sub-path such as
GitHub Pages at `/dd-sports-hub-predictions-live/` because every asset
URL is relative.

`bun scripts/verify-engine.ts` runs the engine headlessly against live
ESPN and prints the refresh numbers (fixture/prediction counts, the Tip
of the Day, the acca legs). Note: the script stands in for a browser by
sending a browser User-Agent — Bun's own default User-Agent is blocked
by ESPN (HTTP 403). The shipped engine sets no headers at all; a real
browser sends its own browser User-Agent automatically.

## Files

- `client/src/engine.ts` — the whole ported logic: ESPN fetching, stats
  engine, refresh/settle/auto-log, localStorage store, board builder.
- `client/src/api.ts` — local async functions with the same names the UI
  calls (`getBoard`, `refreshFeed`, `logTip`, `setTipResult`,
  `deleteTip`, `submitPick`, `deletePick`, `savePlayerName`).
- `client/src/App.tsx`, `Sections.tsx`, `ui.tsx`, `HoloBanner.tsx` —
  the UI, unchanged apart from the Ollama removal.
- `drizzle/` — the original SQL migrations, kept as documentation of
  the record's shape (the live store is localStorage, not SQLite).
- `DATA-PLAN.md` — the data plan from the original build: league list,
  ESPN endpoints, engine, acca and auto-log rules.
