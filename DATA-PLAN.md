# Data Plan

## Context provenance
- `Build DD Sports Hub as a server-backed app, not a static page, so the API-Football key stays on the server only and never reaches a browser or page source.` (verbatim build request; drives fullstack architecture — key lives only in server/src/actions.ts, client imports types only)
- `Use API-Football live minute-by-minute as primary, with SportScore as backup. No demo mode, no mock fixtures.` (verbatim build request; primary fetch is API-Football, fallback is ctx.tool.sports_data when API-Football errors or is rate-limited, labelled honestly in the UI)
- `League order Champions League first, then Premier League, La Liga, Serie A, Bundesliga, Ligue 1, then other European leagues, South American leagues, and cups. No Japanese, Thai or Indian leagues.` (verbatim build request; server-side league priority map + country exclusion filter)
- `Keep the DD Sports Hub name, round logo in the header, and the premium dark purple/navy design with real team badges and simplified layout.` (verbatim build request; design brief)
- `Daniel told Archie not to remove the API-Football key from DD Sports Hub again — keep it wired in live, even if other people use it and burn the quota; worry about that later.` (MEMORY.md standing context; key stays wired, quota errors surface honestly rather than silently swapping to demo data)

## Tested sources
### API-Football v3 (api-sports.io)
**Used by**: getFixtures (primary live + day fixtures), getLiveCount badge
**Test command**: `curl -s -H "x-apisports-key: <key>" "https://v3.football.api-sports.io/status"`, `.../fixtures?live=all`, `.../fixtures?date=2026-11-25`
**Sample output**: status: account Dan, plan Free, requests current 4 / limit_day 100, subscription active to 2026-12-12. live=all: results 20, fixtures with league {id,name,country,logo}, teams {home/away id,name,logo URL on media.api-sports.io}, goals, score, status {short: 1H, elapsed}, events[] (goals/cards with scorer names). date=2026-11-25: results 243 fixtures for the day in one call.
**Processing**: One upstream call per view (`fixtures?date=YYYY-MM-DD`) returns live, upcoming and finished matches together — the efficient path under the 100/day cap. Server caches each date's payload in ctx.db for 60s so all viewers share one upstream call per minute. Filter out leagues whose country is Japan, Thailand or India. Group by league, sort leagues by priority: Champions League (2) → Premier League (39) → La Liga (140) → Serie A (135) → Bundesliga (78) → Ligue 1 (61) → other European leagues → South American leagues → cups/other. Team and league logos are the API's own media.api-sports.io URLs rendered directly (live data imagery, changes with the data).

### SportScore via ctx.tool.sports_data (backup) — REMOVED 2026-11-25
**Removed by**: explicit user instruction ("I don't want no backup. I want the production.")
**History**: Previously the getFixtures fallback when API-Football errored. On 2026-11-25 ~20:00 the API-Football account was suspended (verified directly: `GET /status` and `GET /fixtures?date=2026-11-25` both returned `errors: {access: "Your account is suspended, check on https://dashboard.api-football.com."}`), so the app silently dropped to this backup, which only carried 2–3 Champions League matches — the user saw "all the leagues gone". The backup code path, its `source: "backup"` enum value, and the "Backup feed" footer label are now deleted. On API-Football failure the action serves the last good cached snapshot for that date, or an honest error state carrying the provider's own error message (e.g. the suspension notice) so the cause is visible. Restoring live data requires the account holder to resolve the suspension at dashboard.api-football.com; no code change can substitute for that.

## Long-term data behavior
- **Refresh policy**: Client polls getFixtures every 60 seconds (minute-by-minute as requested). Server serves the ctx.db cache when fresher than 60s, otherwise makes one API-Football call and rewrites the cache row for that date. Manual refresh button forces a re-check (still cache-gated server-side to protect the 100/day quota).
- **Growth**: One cache row per date key, overwritten in place; rows for dates older than 3 days pruned on write. Bounded.
- **Ordering**: League priority order above; within a league, live matches first, then by kickoff time.
- **Time semantics**: Fixture kickoff times are instants from the API (UTC timestamps); rendered in the viewer's local timezone via Intl. Cache as_of shown as a local time. Day bucketing uses the viewer's selected date sent from the client.

## Rejected approaches
- **Tried**: Separate `fixtures?live=all` + `fixtures?date=` calls per refresh
  **Why rejected**: Doubles upstream calls against a 100/day free-plan cap; the single date call already contains the live matches with events.
- **Tried**: Standings / top-scorers tables per league
  **Why rejected**: Each would cost extra API calls per league per refresh and burn the daily quota; out of scope for the scores-first foundation the user asked for.
- **Imagery**: Team/league logos are live API data (media.api-sports.io URLs). The hero header background is one build-time photo, sourced via the image-search skill: a night football stadium under floodlights, media URL `https://worldcup.botchain.info/assets/stadium-final.png` (source page `https://worldcup.botchain.info/`), preflighted (200, image/png, 1487×1058), converted to JPEG and owned at `client/src/assets/stadium-hero.jpg`, imported by the client. Header also carries a live scores ticker (red strip) fed by the same getFixtures data — live fixtures when any are in play, otherwise the day's upcoming fixtures.
- **Header logo**: User-supplied logo, reworked so the outer ring reads "DD Sports Hub" top and bottom around the winged football, crown and blue centre. Supplied file `workspace/dd-sports-hub-assets/media-generation-dd-sports-hub-logo-0-1b976ea5-2ce8-48df-a23b-32d68898421c.webp`, copied in and owned at `client/src/assets/dd-sports-hub-logo.webp`, imported by the client and shown round in the header, replacing the temporary "DD" text badge. Later replaced with the tight-cropped version `workspace/dd-sports-hub-assets/dd-sports-hub-logo-cropped.webp` (1024×1024, cropped to the circle with no white border) at the same owned path, and the header logo enlarged to 80px with the white ring removed so the artwork fills the circle exactly. A later revert shrank it back to 64px with a white ring; restored to 80px, no ring, on 2026-11-25 per the user's request.
