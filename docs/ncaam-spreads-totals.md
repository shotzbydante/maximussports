# NCAAM spreads and totals (ncaam-picks-v2.4.0, Dec 30, 2026)

What the Dec 30, 2026 audit measured, against 72,829 closing spreads and 57,092 closing totals (2011-12 to Dec 2026), and what changed.

## Fixed

- **Locked picks left the board.** A game off the featured slate was only kept while it had a live edge, so a recommended pick disappeared from the page before tip-off once the books moved toward it. Any game with a locked recommended pick now stays until it tips.
- **Closing lines were often not the close.** Snapshots were taken from the board, so the same games stopped being recorded: 58% of 867 snapshots were within 15 minutes of tip-off and about a quarter were more than four and a half hours early. Every upcoming game with a line is now saved on every build, and the build runs every ten minutes when any game is within 40 minutes of tipping.
- **Win chances on totals were too high.** Results land 16.8 points from the closing total (standard deviation), not 13.5. A total a point and a half better than the market wins 53.6%. Spreads were already right (11.0).
- **A pick has to be worth its own price** (`minEv: 0`). A point and a half on a total does not beat -120.
- **The ratings total ran 1.4 points above the closing total.** 65% of total leans were overs. Taken off in `winProjection`. The side is still a coin flip (27,068-26,745).

## On trial

`boxSignals.js`: shooting luck, who sat out the last game, back-to-backs and the last result, added up to points on one side of the spread. Notes are rebuilt each morning by `/api/cron/ncaam/box` from the hoopR box scores.

`node scripts/ncaam/boxBacktest.mjs --data DIR --lines lines.csv --download`, weights from earlier seasons only, calls of one point or more:

| | Record |
| --- | --- |
| 2015-16 to Dec 2026, at the close | 1,694-1,405 (54.7%) |
| 2023-24 on | 575-508 (53.1%) |
| Neutral floors | 233-230 |
| At the morning number, 2021-22 on | 661-576 (53.4%) |

Written on every game as a graded lean (`signal: ncaam_box`, `lowSignalReason: box_shadow`), never recommended. Record at `/api/picks/signals` under `signals.ncaam_box`; `tests.box_signals.ncaam` compares recommended spreads it was with and against.

Our side at the first number three books have posted is recorded for college too (`early_calls`, `tests.early.ncaam`), with every line change in `line_history`.

## Tested and left out

The ratings gap on its own, rest, rematches, pace, turnovers, conference unders, fading teams on a cover streak, and a combined totals model (235-243 in 2023-24). 124 tests were run, so a result under about three and a half standard errors was treated as chance.
