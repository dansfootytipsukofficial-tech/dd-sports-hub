// Headless verification: runs the client engine against live ESPN (no
// browser, no localStorage — the engine falls back to an in-memory store)
// and prints the refresh numbers. Not part of the shipped site.
//
// NOTE: this script patches global fetch ONLY to stand in for a browser:
// Bun's own default User-Agent is blocked by ESPN (HTTP 403), while a
// real browser sends its own browser User-Agent automatically and ESPN
// answers with Access-Control-Allow-Origin: * (verified with curl, both
// with and without a UA). The shipped engine sets no headers at all.
const origFetch = globalThis.fetch;
globalThis.fetch = ((url: string, init?: RequestInit) =>
  origFetch(url, {
    ...init,
    headers: {
      ...(init?.headers ?? {}),
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    },
  })) as typeof fetch;

import {
  getBoard,
  headlinePick,
  refreshFeed,
  resetStore,
} from "../client/src/engine";

resetStore();

const res = await refreshFeed({});
console.log("refresh:", JSON.stringify(res, null, 2));

const board = getBoard({});
const today = board.feed?.days[0];
const tomorrow = board.feed?.days[1];
const todayFixtures = today?.leagues.reduce((s, l) => s + l.fixtures.length, 0) ?? 0;
const tomorrowFixtures = tomorrow?.leagues.reduce((s, l) => s + l.fixtures.length, 0) ?? 0;
const countPreds = (day: typeof today) =>
  day?.leagues.reduce(
    (s, l) => s + l.fixtures.filter((f) => f.prediction !== null).length,
    0,
  ) ?? 0;
console.log(`today: ${board.today} fixtures=${todayFixtures} predictions=${countPreds(today)}`);
console.log(`tomorrow: ${board.tomorrow} fixtures=${tomorrowFixtures} predictions=${countPreds(tomorrow)}`);
console.log(`feed source=${board.feed?.source} stale=${board.feed?.stale} fetchedAt=${board.feed?.fetchedAt}`);
console.log(`title race rows: ${board.feed?.titleRace.length ?? 0} (top: ${board.feed?.titleRace[0]?.team ?? "none"} ${board.feed?.titleRace[0]?.points ?? ""}pts)`);

const spurs = today?.leagues
  .flatMap((l) => l.fixtures.map((f) => ({ league: l, fixture: f })))
  .find(({ fixture }) => fixture.home.name.includes("Tottenham") || fixture.away.name.includes("Tottenham"));
if (spurs) {
  const p = spurs.fixture.prediction;
  console.log(
    `Tottenham check: ${spurs.fixture.home.name} v ${spurs.fixture.away.name} (${spurs.league.name}, ${spurs.fixture.statusShort})` +
      (p ? ` prediction: ${p.pickTeam} ${p.pick === "home" ? p.homePct : p.pick === "away" ? p.awayPct : p.drawPct}% score ${p.scoreHome}-${p.scoreAway} reason: "${p.reason}"` : " NO PREDICTION"),
  );
} else {
  console.log("Tottenham check: no Tottenham fixture in today's board");
}

const tip = headlinePick(board);
if (tip?.fixture.prediction) {
  const p = tip.fixture.prediction;
  console.log(
    `Tip of the Day (${tip.dayLabel}, ${tip.league.name}): ${tip.fixture.home.name} v ${tip.fixture.away.name} — ${p.pickTeam} win ${p.pick === "home" ? p.homePct : p.pick === "away" ? p.awayPct : p.drawPct}% — ${p.scoreHome}-${p.scoreAway} — "${p.reason}"`,
  );
} else {
  console.log("Tip of the Day: none");
}

const acca = board.acca.today;
if (acca) {
  console.log(`Acca of the Day (${acca.day}, ${acca.status}): combinedPct=${acca.combinedPct}%`);
  for (const leg of acca.legs) {
    console.log(`  leg: ${leg.pickTeam} to win ${leg.pct}% — ${leg.homeTeam} v ${leg.awayTeam} (${leg.leagueName}) [${leg.result}]`);
  }
} else {
  console.log("Acca of the Day: none built");
}
console.log(`Acca record: won=${board.acca.record.won} lost=${board.acca.record.lost} pending=${board.acca.record.pending}; past accas=${board.acca.past.length}`);
console.log(`Record: total=${board.record.total} landed=${board.record.landed} lost=${board.record.lost} pending=${board.record.pending} hitRate=${board.record.hitRate} streak=${board.record.streak}`);
console.log(`Game: player=${board.game.playerName} points=${board.game.profile.points} picks=${board.game.picks.length}`);
