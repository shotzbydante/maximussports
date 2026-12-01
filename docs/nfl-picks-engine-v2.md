# NFL picks engine v2

Model `nfl-picks-v2.1.0`, config `nfl-picks-v2-2026-11-22a` (v2.1.0 turned the wind rule from a 15 mph switch into a ramp; see below). Replaces `nfl-picks-v1.0.0`.

## What a pick is now

A bet is **recommended** only when one book's posted line and price beat the market's own fair number by a fixed margin of expected value, counted at the real price with pushes.

- **Fair number.** Every book's line and both prices are converted to the margin or total they imply; the median across books is the consensus (`v2/market.js`). Five books minimum.
- **Expected value.** Win, push and lose probabilities come from a margin curve re-weighted by how often each final margin has occurred since 2015, so the hook through 3 or 7 is priced at what it is worth (`v2/distribution.js`). Moneylines are priced from the moneyline market, never from the spread.
- **Tiers** are fixed: tier 1 at +4.0% EV, tier 2 at +2.5%, tier 3 at +1.5%. A pick's tier does not depend on the rest of the slate.
- **One side bet per game.** Spread and moneyline are one opinion; the better-priced is the pick.
- **Holds.** A starting quarterback listed questionable or doubtful, a missing injury report, a stale or implausible price, a game more than 72 hours out, or a moneyline outside -450/+400 keeps the game on tracking. The reason is shown.
- **Wind against an Over (2.3.0, Nov 28, 2026).** An Over is held to tracking when the game is outdoors and sustained wind of 10 mph or more is forecast (`wind_over`), or when there is no wind forecast yet (`no_forecast`; forecasts start 48 hours out, the lock window 72). Overs in 10+ mph wind are 691-847 against the closing total since 2003 (44.9%), and 281-395 since 2015 (41.6%); under 10 mph they are 1,420-1,351 (51.2%). The wind ramp takes 0.12 points per mph off the fair total, which is far too little to stop an Over that a book has mispriced by a point. Found in the Week 11 and 12 audit: the one Over the engine lost was in 10+ mph wind, and an Over locked for Week 13 had 11 mph forecast.

Everything else is a **tracking pick**: the model's lean on each market, locked a day before kickoff and graded, never promoted.

The three tracking leans answer different questions (model version 2.2.0, Nov 22, 2026):

- **Spread lean**: the side the ratings prefer against the market line, scored by the size of the gap.
- **Total lean**: over or under, by the ratings' projected total against the market total.
- **Moneyline**: judged on value alone. Of the two sides, the engine tracks the one whose best clean price pays the most against the market's fair price, and `ev` says whether there is any value in it. At +1.5% or more it is a recommended pick like any other. From +0.5% to +1.5% it is tracked as **thin value** (`lowSignalReason: 'thin_value'`): better than fair, under the bar. Below +0.5% (`evThresholds.thin`) an edge is rounding and the pick is recorded as no value. It no longer follows the spread lean's side. Before 2.2.0 it did, which made it the underdog in most games whatever the price: in Week 11 all twelve moneyline leans had negative expected value and the top-ranked one was a +980 long shot priced at -21%.

The picks page lists a moneyline only when it has value (recommended, or +0.5% and up), ranked by expected value, and says so when none does. In Week 11 none did: the closest was KC -1250 at +0.1%.

Every tracking pick scores between 25 and 49, so none can outrank a recommended pick. A moneyline priced outside -450/+400 is still held as "extreme price", value or not.

## Why the ratings do not move the fair number

`node scripts/nfl/backtest.mjs --data <dir> --download` replays 2011 to 2025, rating each week only on games already played, against nflverse closing lines.

| Model | Games | Side MAE (close) | Side weight | Total MAE (close) | Total weight |
| --- | --- | --- | --- | --- | --- |
| v2 ratings + quarterbacks | 4,096 | 10.21 (10.01) | 0.04 ± 0.08 | 10.54 (10.44) | 0.13 ± 0.09 |
| v2 without quarterbacks | 4,096 | 10.30 (10.01) | -0.02 ± 0.07 | 10.60 (10.44) | 0.04 ± 0.08 |
| v1-style (points, this season only) | 3,855 | 10.52 (10.01) | -0.03 ± 0.06 | 10.98 (10.45) | -0.11 ± 0.06 |

"Weight" is the slope of (result − close) on (model − close): the share of the model's disagreement with the closing line that shows up in results. Zero means the line was right.

- v2 is a better forecast than v1 (0.3 points of MAE on sides, 0.4 on totals) and the quarterback layer is worth about 0.1 of that.
- Neither model's disagreement with the close predicts results. When v2 and the close differ, the model's side covered 50.0%, 50.2%, 49.3% and 54.1% of the time for gaps of 0–1.5, 1.5–3, 3–5 and 5+ points (the last bucket is 185 games).
- v1's total leans ran the wrong way: weight -0.11 ± 0.06.

So `modelWeight` defaults to `{ side: 0, total: 0 }`. It is a config value. If the engine's own closing-line record ever shows the leans beating the close, raise it and the fair number moves.

The backtest is against closing lines. It cannot test picks locked earlier in the week, or the price-edge picks, because there is no history of per-book prices. Closing-line value on the live record is the test for those.

## Ratings (`v2/ratings.js`, `v2/qb.js`, `v2/project.js`)

| | v1 | v2 |
| --- | --- | --- |
| Inputs | Final scores, this season | Final scores and offensive EPA (30% weight), this season and two before it, decayed by week |
| Prior | League average for every team | The same team last season, fading as games arrive |
| Shrinkage | `games / (games + 4)` after the solve | Ridge inside the solve |
| Quarterback | None | EPA per play, shrunk to replacement; points added or removed when this week's starter is not who produced the rating |
| Rest | Score bonus | 0.6 points off a bye |
| Totals environment | None | Roof +1.7, outdoors -0.8, wind -0.3 per mph above 10, deep cold -2.0 |
| Home field | 1.7 | 1.8 |

Parameters were tuned on 2011–2019 and checked on 2020–2025.

**Unit grades** (`v2/units.js`): pass offense, run offense, pass protection, pass defense, run defense and pass rush on a 0–100 scale (50 average), from nflverse EPA, sacks and quarterback hits. They are results per play, not film grades. Each grade carries a `source`.

## Situations (`v2/situations.js`)

Measured on 6,232 games, 2003–2025, against closing lines (`--situations`).

| Spot | Record ATS | Since 2018 | Moves a pick? |
| --- | --- | --- | --- |
| West-coast road team, kickoff by 1:05 PM ET | 204-209 (49.4%) | 76-68 (52.8%) | No |
| Division road underdog | 733-640 (53.4%) | 250-211 (54.2%) | No |
| Off a bye against normal rest | 353-339 (51.0%) | 108-119 (47.6%) | No |
| Thursday road team | 138-143 (49.1%) | 65-65 (50.0%) | No |
| Favorite of 6+ with a division game next | 283-291 (49.3%) | 101-107 (48.6%) | No |
| Favorite of 3+ after an upset win | 229-247 (48.1%) | 73-67 (52.1%) | No |
| First-year head coach vs a 48-game veteran | 488-503 (49.2%) | 191-211 (47.5%) | No |
| Under in sustained wind of 15+ mph | 312-235 (57.0%) | 91-68 (57.2%) | Yes: see the wind ramp below |
| Under in sustained wind of 10 to 15 mph | 535-456 (54.0%) | 191-129 (59.7%) | Yes: see the wind ramp below |

Coach career cover margin predicts future cover margin with slope 0.39 ± 0.17 over the full period and 0.11 ± 0.27 since 2018. The spots that matter to the game are already in the line. They are shown on each game with their record; only wind earns a weight. Division road underdogs are the nearest miss and worth re-measuring each season. Unders also ran 56.6% in 10–15 mph wind from 2011 to 2025; the threshold stays at 15 until that holds up on forecast wind.

### The wind ramp (v2.1.0)

v2.0.0 took a flat 1.2 points off the fair total at 15 mph or more and nothing at 14.9. That made a pick depend on a tenth of a mile per hour, or on which forecaster was asked, and it gave a 15 mph game the same credit as a 25 mph one.

The rule is now proportional. Fitted through zero on the 1,560 outdoor games since 2003 with sustained wind of 10 mph or more, each mph above 10 was worth **0.176 ± 0.069 points** to the under against the closing total, levelling off at 20 mph (`node scripts/nfl/backtest.mjs --situations`). Below 10 mph wind shows nothing. The slope is cut by 0.7, the same factor the flat rule used, because the history is measured wind and we act on a forecast.

| Forecast wind | Off the fair total |
| --- | --- |
| 10 mph or less | 0 |
| 12 mph | 0.24 |
| 15 mph | 0.60 |
| 18 mph | 0.96 |
| 20 mph or more | 1.20 |

`windTotalShift()` in `src/features/nfl/picks/v2/situations.js`; parameters `windStartMph`, `windFullMph`, `windShiftPerMph`. The forecast must still be inside 48 hours. It is more cautious than the old rule at 15 mph (0.6 against 1.2) and the same at 20. At ordinary prices a wind under now needs about 19 mph to be recommended on wind alone; at lower speeds the wind adds to a price edge instead of making the pick by itself.

An under counts as a wind pick (capped at tier 2 and conviction 79) only if it would not clear the bar without the wind shift. One that qualifies on price alone is a price pick, with the wind shown as context.

## Locking, closing lines, units

- **Lock at first publish** (`v2/locks.js`, `api/_lib/nflPicksStore.js`). A recommended pick is stored once with its line, price and book. The board shows that ticket until kickoff and it is the ticket graded. Partial unique indexes stop two serverless instances locking the same market.
- **Model leans** are locked once, 24 hours before kickoff.
- **Scheduled builds** (`api/cron/nfl/build-picks.js`, every ten minutes). The handler builds hourly inside the lock window, every eight minutes in the 25 minutes before a kickoff, and every six hours otherwise.
- **Closing line.** Each build overwrites one row per game in `nfl_line_snapshots`; the last one before kickoff is the close.
- **Grading** (`api/cron/nfl/settle-yesterday.js`) writes units at the stored price and closing-line value: the expected value of the locked ticket against the closing consensus, and points against the closing line.
- **Writes happen in production only.** Preview deployments share the production database.

## Data sources and health

| Feed | Used for | If it fails |
| --- | --- | --- |
| ESPN scoreboard | Schedule, status, week, roof flag | No board; last snapshot is served |
| ESPN injuries | Quarterback status | Every game held to tracking |
| ESPN standings, team schedule | Team pages, season page | Those pages degrade |
| The Odds API (`regions=us`) | Per-book lines and prices | Last pull is served; prices then read as stale |
| nflverse (CC BY 4.0) | Ratings, EPA, quarterbacks, starters, coaches, rest | Leans and context drop out; quarterback guard cannot clear a game, so nothing is recommended |
| Google Weather API or National Weather Service | Kickoff wind and temperature | No wind adjustment |

`GET /api/nfl/health` calls each ESPN endpoint live, checks the fields the app reads, and reports nflverse freshness, the last odds pull and remaining Odds API quota, the weather provider, the model's status and whether the migration has been applied.

**Odds API budget.** A pull costs three credits. The cron makes roughly 190 pulls a week (about 2,500 credits a month) on top of page traffic, which now shares one pull across instances through KV. `NFL_BUILD_INTERVAL_MIN` (default 60) widens the hourly interval.

**Weather.** Forecasts are requested for the stadium the game is played in, including neutral sites on file in `src/sports/nfl/venues.js` (Mexico City, London, Germany, Madrid and others). International sites need the Google provider; the National Weather Service only covers the United States. Set `GOOGLE_WEATHER_API_KEY` (or `GOOGLE_MAPS_API_KEY`) with the Weather API enabled to use Google's hourly forecast; without it the engine uses api.weather.gov, which is free and covers US stadiums only.

## Position-group grades from PFF

PFF Pro ($199.99 a year) includes an API. Its terms of use (last updated March 24, 2026; sections 1.2, 1.5 and 14) limit that API to personal, non-commercial use and prohibit using API data in a betting, fantasy or advisory product offered to others, hosting an application where others can reach it, and scraping. Maximus Sports is that kind of product, so the consumer API is not a route. Grades for a commercial product need a data license from PFF's enterprise business (part of Teamworks since March 2026).

The engine is ready for one: every unit grade carries a `source`, and `buildUnitGrades` output is keyed by team and unit. A licensed feed replaces grades unit by unit. Before it is given weight it should go through the same backtest as everything else.

## Google Cloud and Maps Platform sources

| Source | Would close | Notes |
| --- | --- | --- |
| Weather API (`weather.googleapis.com`) | Kickoff wind, temperature, precipitation | Wired in; needs a key. Hourly out to 240 hours, global, so it covers international games the National Weather Service cannot |
| BigQuery | A proper backtest warehouse | Load nflverse play-by-play and the engine's own line snapshots; per-book price history is the missing data for testing price-edge picks |
| BigQuery public NOAA datasets | Historical game-day weather | Checks the wind result against station data instead of nflverse's field |
| WeatherNext on BigQuery / Earth Engine | Forecast-versus-actual studies | Research, not serving |
| Vertex AI Gemini with Google Search grounding | Injury and depth-chart news between ESPN updates | Could clear or raise the quarterback hold sooner; needs evaluation before it gates a pick |
| Routes API, Time Zone API, Elevation API | Travel distance, body clock, altitude | The travel spots tested here show no edge against the close, so low priority |

## Migration

Run `docs/nfl-picks-v2-migration.sql` in Supabase **before merging**. Additive and safe to run twice: lock and closing-line columns on `picks`, `units` on `pick_results`, `nfl_line_snapshots`, and `by_pick_role` and `performance` on `picks_daily_scorecards`. Until it is run the board works but nothing is locked or graded; `/api/nfl/health` reports `storage.ok: false`.

`by_pick_role` fixes an older fault in every sport: the shared scorecard builder has written that field since the hero/tracking split, the column never existed, and each scorecard carrying it was rejected. Only empty "no picks" rows were being saved.

## Not done

- Tracking picks on the board are the current lean; the graded lean is the one locked a day out. They can differ if a quarterback changes inside the last day.
- No per-book price history, so price-edge picks cannot be backtested, only measured forward.
- The NFL emails, Content Studio slides and Instagram autopost still do not exist.

## Roster talent (context only)

`src/features/nfl/picks/v2/talent.js` adds position-group matchups to each game's engine block (`engine.talent`, `byGame[].talent`) and one context bullet on picks. Team grades are Maximus's own blend of Madden NFL 27 overall ratings, PFF position ranks and 2026 production, built in the player workbook (a Google Sheet, not in this repository). The engine loads only the blended team grades, from the active `picks_config` row for sport `nfl_talent` (`api/_lib/nflTalent.js`).

A matchup edge is the offense unit's distance above league average minus the opposing defense unit's: quarterback v pass defense, pass protection v pass rush, receivers v coverage, run game v run defense. Three points is an edge, six a big one.

It moves no fair number and makes no pick. The blend's weights are judgment, there is one snapshot, and the PFF files held ranks without grades, so it cannot be tested against closing lines yet. To refresh it, rebuild the workbook and insert a new active `nfl_talent` row.

### Talent on the team and game pages

`GET /api/nfl/talent` serves one team (`?team=49ers`) or one game (`?away=vikings&home=49ers`): overall, offense and defense talent with league ranks, the 11 position-group grades, the 8 unit grades, three strengths and three weaknesses, and each team's counted starters with Madden overall, PFF rank, production score, Maximus score, position rank and tier. For a game it adds the unit matchups from `talentMatchups()`.

The page data comes from a second `picks_config` row, sport `nfl_talent_detail`, shaped by `src/features/nfl/talent/talentView.js`. Players are stored one string per team (`group|pos|name|madden|pffRank|production|score|groupRank|xFactor`, joined by `;`). Neither row is in this repository. To refresh both: rebuild the workbook, then replace the two rows.

UI: `TeamTalent` on `/nfl/teams/:slug` and `MatchupTalent` on the new `/nfl/games/:away-at-:home` page (`src/components/nfl/NflTalent.jsx`). Game cards link to the matchup page.

## Post-game review (`v2/review.js`)

Every stored pick is reviewed after its game ends, win or lose. The review explains one result. It never changes the engine: reviews go into a ledger, and a line in the ledger is only raised for a decision once it has enough results over enough weeks.

### What runs

- **`api/cron/nfl/review-games.js`**, every half hour. It does nothing until a game with stored picks has had time to finish (170 minutes after kickoff). Then it grades the slate with the same code the overnight cron uses (`api/_lib/nflSettle.js`), so results are on the record soon after the final whistle, and reviews every newly graded pick. `?date=YYYY-MM-DD` backfills a slate; `?force=1` re-reviews.
- **It waits for a finished box score.** ESPN's game summary can lag the final whistle (a summary with 28 minutes of possession was served for a game the scoreboard already had as final). The review checks the summary against the graded score, or a full game's time of possession, and leaves the game for the next run if it does not match. After eight hours it reviews the game without a box score.
- **Before kickoff**, each board build saves what the engine believed about every upcoming game (`saveGameContexts` in `api/_lib/nflReview.js`): the line, the ratings projection, wind, the roster-talent lean, the schedule spots, the expected quarterbacks. Kept in KV for three weeks; the last save before kickoff is the one the review reads.
- **Storage**: `picks_audit_artifacts`, one row per slate date. `summary` holds the slate's pick reviews and input results, `signal_attribution` the season-to-date ledger as of that slate, and `recommended_deltas` is always empty. No migration.
- **Where it shows**: each graded pick in the results table carries a "What happened" line (`/api/nfl/picks/scorecard` adds `review` to the pick). The full ledger is `GET /api/nfl/picks/review`, admin or cron only.

### What a review answers

1. **How it finished.** Points the ticket won or lost by. Three or fewer is a coin flip; ten or more is decisive.
2. **Was the number good.** The locked ticket priced at the closing consensus. For a recommended pick: still positive (a good number), about zero (the edge was gone by kickoff) or negative (the market moved against it). A pick can win with a bad number and lose with a good one, and the two are counted apart.
3. **What the game said.** Yards, turnovers and return touchdowns from ESPN's game summary, turned into points with a least-squares fit on 1,359 regular-season games, 2021 to 2025 (nflverse):

   | | Fit | Error |
   | --- | --- | --- |
   | Margin | 0.9 for the home team + 0.065 per yard gained more than the opponent + 4.25 per turnover won + 5.4 per return touchdown | 9.2 points |
   | Total | -19.8 + 0.0863 per combined yard + 6.5 per return touchdown | 9.5 points |

   Turnovers add nothing to the total once yards are known (-0.09 ± 0.18). When the yardage alone says the ticket should have finished six or more points the other side of the number, the result is marked unlucky (a loss) or fortunate (a win). The error is about nine points either way, so this describes a game; it does not re-grade it.
4. **What changed after the lock.** The line moving against the pick, a market that never moved for the wind, a price edge that was gone by kickoff, a quarterback starting whom the engine did not expect, a wind forecast that moved five mph or more between lock and kickoff.

### Inputs graded against the closing line

Whether or not it led to a pick, each input is graded on every game: the roster-talent lean, the ratings side and total when they sit a point or more from the line, the under in 10+ mph wind, each schedule spot and the biggest unit mismatch. This is how an input with no weight earns one, and how one with weight would lose it. An input that knows nothing covers half the time, so each is measured against 50%.

### When a trend may change the engine (`TREND_RULES`)

| Stage | Bar | What happens |
| --- | --- | --- |
| Logging | Under 30 results | Recorded. Nothing is concluded, however lopsided. |
| Nothing | 30+ results, inside 1.5 standard errors | No trend. |
| Watching | 30+ results, 1.5 standard errors from break-even | Named in the weekly review. No change. |
| Decision | 60+ results over 4+ different weeks, 2 standard errors | A test is run: the backtest where history exists (ratings, wind, spots), a four-week shadow configuration where it does not (talent, pick rules). |
| Change | The test agrees, and Dante approves | New model or config version, noted in this document. |

For picks the yardstick is closing-line value whenever most of the picks have one, because it settles faster than wins and losses; otherwise units. One game cannot move a line past Logging, and one week cannot move it to Decision. With roughly 40 lines in the ledger, two would cross two standard errors by chance alone, which is why Decision triggers a test and not a change.

At about three recommended picks a week, the recommended-pick lines will not reach 30 results this season. Model leans (about 33 a week) and the inputs get there in weeks.


### Audit of Weeks 11 and 12 (Nov 28, 2026)

Seven recommended picks graded: 3-4, -1.25 units, average closing-line value +2.7%, five of seven better than the close. Tested against history before anything changed:

- **The wind ramp stays as it is.** Fitted on outdoor games with 8+ mph wind, 2003 to 2025, the ramp's own shape wants a multiplier of 1.00 ± 0.39. Steeper or earlier ramps fit 2015 to 2025 better (1.4 to 1.6) and fit 2003 to 2014 worse than no ramp at all. Unders in 10 to 15 mph wind are 268-183 since 2015 and 267-273 before. The band now has its own ledger line (`wind_under_10_to_15`).
- **The ratings are compressed.** Their margins have a spread of 5.2 points against the market's 6.3, so 84% of spread leans land on the underdog (96% when the spread is 10 or more). Those leans cover 50.0%. Scaling the margin by 1.15 lowers the error from 10.217 to 10.207 and cuts the share to 70%, with the weight against the close still inside its error (0.08 ± 0.08). Not changed here: it moves no recommended pick.
- **Ratings totals far from the line** have their own ledger line (`ratings_total_4plus`): 147-119 at 4+ points from 2011 to 2025 (55.3%), 59-40 at 5+.

## ATS records (December 1, 2026)

Each team's record against the spread is now kept next to its actual
record (`src/features/nfl/picks/v2/atsForm.js`), built from the same
nflverse game file as the ratings. It rides on every game as `ats` and has
**no weight on any fair number or pick**.

Three flags are saved before kickoff and graded against the closing spread
in the post-game review, as ledger lines:

| Ledger line | Side it names | 2011 to 2025 |
| --- | --- | --- |
| `ats_better` | The team with the better ATS record, by 20+ points | 422-468 (47.4%) |
| `ats_cold` | A team at 30% ATS or worse | 276-243 (53.2%) |
| `ats_recordOverAts` | A winning team that has not covered (won 65%+, covered 40% or less), or the opponent of a losing team that has (won 35% or less, covered 60%+) | 82-54 (60.3%) |

Teams need five games that season. A good ATS record has not been a reason
to back a team; the market adjusts. The third line is the only one of
fourteen splits tried that stood out, which is about what chance produces,
and all of it is since 2018 (66-37; 16-17 before). It stays at zero weight
under the usual rule: 60 results over four weeks at two standard errors
before a shadow test.

## The weekly card (December 1, 2026)

Set by Dante. `src/features/nfl/picks/v2/lockSchedule.js`.

- **Tuesday, after Monday night:** once every game of the current week is
  final, the picks board moves to the next week (`fetchPicksWeekPage` in
  `api/_lib/nflSlate.js`) instead of waiting for ESPN to roll over. The
  board is a **draft**: picks show and can change, and nothing is locked or
  counted. The engine now prices every game within a week of kickoff
  (`lockWindowHours: 192`, was 72).
- **Wednesday 9 AM PT:** Thursday games lock.
- **Friday 9 AM PT:** every other game (Friday to Monday) locks.
- A game locks at the later of those two times that falls before its
  kickoff, within its Tuesday-to-Monday week. A Tuesday game locks on sight.
- **At the lock** the card's recommended picks and the model's lean on
  every other market are locked together. Leans used to lock 24 hours
  before kickoff; recommended picks used to lock the moment they appeared.
- **After the lock the card is frozen.** A recommended pick the engine
  finds later (a Sunday-morning price, a game-day wind forecast) is shown
  as a tracked "late find" (`after_lock`), not added. Each late find is
  saved before kickoff and graded on its own ticket in the post-game
  review (`late_find` ledger line), so the cost or saving of the freeze
  is measured.
- The build cron builds at each lock time (reason `scheduled_lock`), so a
  card locks within ten minutes of 9 AM.

Knock-on effects: pick alerts for a card go out at its lock; MAX HEAT 5
reads locked rows, so it fills on Wednesday (Thursday's game) and Friday.
