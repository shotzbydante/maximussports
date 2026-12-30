# NCAAM picks engine v1

Model `ncaam-picks-v1.0.0`, config `ncaam-picks-v1-2026-11-30a`. Replaces the browser-side `src/utils/maximusPicksModel.js` for the NCAAM pages (that file still feeds the emails and Content Studio).

## What a pick is

The same two strengths of call as the NFL engine (`docs/nfl-picks-engine-v2.md`).

- **Recommended pick.** One sportsbook's posted line and price beat the market's own fair number by a fixed margin of expected value. The fair number is the median across every book that has the game (five minimum). Tiers are fixed: +5.0%, +3.5%, +2.5%. One side bet and one total per game at most; at most 12 a day. Looked for on every Division I game.
- **Lean.** The side or total Maximus ratings prefer against the consensus line. Scored 25 to 49, so it can never outrank a recommended pick (which starts at 62). Written for featured games only: a ranked team, or a team the app has a page for. A moneyline is listed only when a price beats fair by 0.5% or more.

Holds, each shown with its reason: a stale price (30 minutes behind the freshest book), a price too good to be true (above +9%), tip-off more than 24 hours out, a moneyline outside -450/+400, a spread beyond 22.5, fewer than five books, and ratings that sit 8 or more points from the line (usually a missing player).

## What is not verified

- **Superseded Dec 30, 2026: measured at 11.0 and 16.8, see `ncaam-spreads-totals.md`.** The score spreads are assumed, not fitted. `DIST.marginSd = 11.0` and `DIST.totalSd = 13.5` in `src/features/ncaam/picks/distribution.js` decide what half a point is worth. There is no closing-line history for college basketball in the app to fit them on. They are set wide, which recommends fewer bets. With them, a book one point off the market at -110 is worth +2.4% on a spread and +1.1% on a total; 1.5 points is +6.0% and +4.0%. Refit once `ncaam_line_snapshots` has a few hundred closed games.
- **The ratings have not been backtested.** They are an opponent-adjusted scoring margin from this season's finals (ridge regression, blowouts capped at 28, 3.0 points of home court). No possessions, no injuries, no rosters, no prior from last season. In November they run on six to nine games a team. That is why they only make leans and never move the fair number.
- Nothing here has run against live feeds except on a preview deployment. The tests use made-up scoreboards and odds.

## Data

| Feed | Used for | If it fails |
| --- | --- | --- |
| ESPN scoreboard, `groups=50` | Every Division I game: status, score, rank, record, venue | The last slate is served |
| The Odds API `basketball_ncaab`, `regions=us` | Per-book lines and prices | The last pull is served |
| ESPN scoreboard, past days | Season finals for the ratings, stored per day in KV | Ratings from the days loaded so far; leans drop out without them |

The old NCAAM feed asked ESPN for the default scoreboard, which is Top 25 games only. On Nov 30, 2026 that was one game.

**Odds API budget.** One pull is three credits and is shared across instances through KV for `NCAAM_ODDS_TTL_MIN` minutes (default 15). With the scheduled build that is at most 96 pulls a day, about 290 credits, on top of the existing NCAAM odds calls in `api/_sources.js`.

The two feeds spell schools differently. A game is matched on tip-off time (45 minutes) and then on shared words in both team names (`api/ncaam/live/_odds.js`); both names must clear 0.6.

## Locking and grading

- A recommended pick is locked the first time it is published, with its line, price and book. A lean is locked six hours before tip-off. Rows go in the shared `picks` table with `sport = 'ncaam'`; no migration is needed for that.
- `api/cron/ncaam/build-picks` runs every 10 minutes and builds every run when a featured game tips within three hours, every 30 minutes otherwise, hourly when nothing is left today.
- `api/cron/ncaam/settle-yesterday` (10:30 UTC) grades in units at the locked price. `build-scorecard` (10:45 UTC) writes the daily row the season record adds up.
- Closing-line value uses `ncaam_line_snapshots` (`docs/ncaam-picks-migration.sql`, applied to production on Nov 30, 2026): each build overwrites one row per game, and the last one before tip-off is the close.
- Writes happen in production only (`VERCEL_ENV=production`, or `NCAAM_PICKS_PERSIST=1`).

## Who sees what

The same as the NFL. `/ncaam` is open. `/ncaam/insights`, `/ncaam/games` and the matchup page preview and then ask for an email when signed out; on the picks page a signed-out reader gets the recommended picks topped up to three calls. Book-by-book prices on the matchup page are Pro.

## Files

| File | What it holds |
| --- | --- |
| `src/features/ncaam/picks/distribution.js`, `market.js` | Win/push/lose pricing, consensus, best offer |
| `src/features/ncaam/picks/ratings.js` | Maximus ratings and the projection |
| `src/features/ncaam/picks/buildNcaamPicks.js` | The engine |
| `src/features/ncaam/picks/locks.js`, `pickHelpers.js` | Locked tickets, closing-line value, page helpers |
| `api/ncaam/live/`, `api/_lib/ncaamSlate.js`, `ncaamResults.js` | Scoreboard, odds, season results |
| `api/_lib/ncaamPicksBuilder.js`, `ncaamPicksStore.js`, `ncaamSettle.js` | Board, storage, grading |
| `api/_lib/ncaamBrief.js`, `api/ncaam/chat/homeSummary.js` | The brief |
| `api/_lib/ask/ncaam.js` | Ask Maximus: college connector, tools, cards |
