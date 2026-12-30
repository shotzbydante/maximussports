# NBA v3 and NCAAM v2: picks ranked by win chance (Dec 9, 2026)

Same direction as the NFL in `nfl-picks-v3.0.0`: a pick is recommended and ranked on how likely it is to win, not on one book's price differing from the others.

## What the graded picks said (deduped by game and market, latest row)

**NCAAM** (Nov 30 to Dec 7, 2026; `ncaam-picks-v1.0.0`)

| Group | Record | Units | Note |
| --- | --- | --- | --- |
| Recommended spreads and totals at a better number than the market | 128-96 (57.1%) | +21.2 | beat the close by 1.3 points on average; p about 0.03 |
| Recommended spreads and totals, price only (same number, better juice) | 9-2 | +8.0 | 11 picks |
| Recommended moneylines (a better price on the same team) | 12-13 | +0.6 | |
| Ratings leans, spreads | 39-52 | -15.7 | 37-44 on underdogs |
| Ratings leans, totals | 22-40 | -19.6 | 13-26 on overs; p about 0.02 |

**NBA** (Nov 22 to Dec 8, 2026, regular season; `nba-picks-v2.5`-`v2.7`)

| Group | Record | Units |
| --- | --- | --- |
| Tier 1-2 totals (recent scoring) | 34-17 (66.7%) | +5.7 |
| Tier 3 totals | 11-17 | -0.4 |
| Tier 3 moneylines | 7-17 | -4.5 |
| Tracked spread leans on underdogs | 30-15 | +6.9 |
| Tracked spread leans on favorites | 14-18 | -8.3 |

With twenty-odd cells, one or two will look significant by chance. Only the backtests below decide what the engines use.

## Backtests

`node scripts/nba/backtest.mjs --download` replays 23,611 NBA games (2007-08 to Jan 2026, closing spread and total, days of rest) through the live engine's own inputs, using only games already played.

- Season ratings (`seasonRatings.js`) against the spread: no gap size beats 50% (0-2 points: 5,112-5,270).
- Recent-scoring fair total (the source of the tier 1-2 totals): no gap size holds up; since 2023 the 10+ point gaps went 413-492.
- Home team played last night, road team did not: road team covered 991-869 (53.3%); 537-490 to 2019, 454-379 since.

`node scripts/ncaam/backtest.mjs --games <csv>` replays 8,982 college games with closing spreads (2021-22 and 2022-23, sportsdataverse ESPN play-by-play) through `buildRatings`/`projectGame`.

- Ratings carry almost nothing the close does not (weight 0.07) and run flat: projection = 0.76 + 0.684 x line, so the raw side is usually the underdog.
- With the slope undone, gaps of 8+ went 139-110 (55.8%, p about 0.06); everything else 4,209-4,384.
- Dec 30, 2026 update (docs/ncaam-win-model.md): on seven seasons the 8+ gaps went 441-461, so no gap counts as strong from ncaam-picks-v2.3.0, and the leans are built from ratings that start each team from last season.
- No college closing totals were available, so ratings totals are untested. Against our own closing snapshots (202 games) they went 95-103.
- The consensus margin spread is 11.14 points, matching `DIST.marginSd = 11.0`.

## What changed

**NCAAM `ncaam-picks-v2.0.0`** (`src/features/ncaam/picks/outcome.js`)
- Recommended: spreads and totals whose win chance at the number on offer (consensus of every book, vig removed, pushes set aside) is at least 53.5 / 54.5 / 55.5% for tiers 3 / 2 / 1, at a price no worse than -125. Ranked by win chance. On the graded picks this bar keeps 196 of 235, 112-84 (+17.9 units).
- Moneylines are never recommended. Featured games get a "most likely winner" call, tracked.
- Leans take the ratings' side with the flatness undone and carry the calibrated record (50%, or 54.1% at 8+ points).

**NBA `nba-picks-v3.0.0`** (`src/features/nba/picks/v2/outcome.js`)
- Recommended: the road team against the spread when the home team played last night and it did not (53.1% after shrinking, tier 3). Expect zero to two a night.
- Spreads and totals otherwise stay as leans at 50%; moneylines are the most likely winner, tracked.
- `api/_lib/nbaPicksBuilder.js` adds who played yesterday to `gameContext[gameId].rest`.
- `NBA_LEGACY_CONFIG` (outcome stage off) is kept for the tests that pin the v2.7 layer.

## Not done

- No injury feed for either sport.
- NCAAM totals SD (13.5) and the ratings totals are unfitted; refit from `ncaam_line_snapshots` once a few hundred games have closed.
- The NBA odds file ends Jan 7, 2026; refresh the calibration when a newer file exists.
