# DD Sports Hub

Live scores app — football first, then all sports.

Saved from Muse, version 8 (2026-11-25): v7 full league list (Champions League first, then Premier League, La Liga, Serie A, Bundesliga, Ligue 1, other European and South American leagues and cups; no Japanese, Thai or Indian leagues) plus the top header board from the first design (live-scores-football) — stadium backdrop, big DD Sports Hub title, round DD Sports Hub logo, live stat chips and match clock, red scores ticker underneath, purple scores section below.

## Live data

Live data comes from API-Football, server-side only. The API key is NOT in this repo — set it as an environment variable:

```
API_FOOTBALL_KEY=your-api-football-key-here
```

Note: on 2026-11-25 the API-Football account behind the live app was suspended, so live data cannot flow fresh until that suspension is cleared on the API-Football dashboard. Until then the app serves the last good cached snapshot for the day.

## Images not in this push

Binary assets are not included in this text-only push — add them back to `client/src/assets/` before building: `dd-sports-hub-logo.webp`, `stadium-hero.jpg`, `board-stadium.jpg`, and `badges/*.png` (12 club badges).

## Run

This is the Muse fullstack source (client + server actions, Drizzle/SQLite cache). Install with Bun and follow the build in `package.json` / `client/build.mjs`. Deploying to Netlify needs the server actions adapted to Netlify Functions, with `API_FOOTBALL_KEY` set in Netlify environment variables.
