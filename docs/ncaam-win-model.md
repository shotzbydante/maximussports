# NCAAM win model (shadow Dec 30, 2026; in the engine from ncaam-picks-v2.3.0)

First build from the March Madness moneyline audit (Dec 29, 2026). The live ratings start every team from average each November. The win model is the same ratings with each team starting from 90% of where it finished last season.

## Replay

`node scripts/ncaam/winModelBacktest.mjs --games <csv>` on every final from 2017-18 to Dec 28, 2026, each season starting from the one before:

| | Games | Winners | Brier |
| --- | --- | --- | --- |
| Ratings from zero (live) | 41,703 | 70.9% | 0.1877 |
| Last season carried in, same games | 41,703 | 71.5% | 0.1848 |
| Early-season games only the carried ratings can call | 7,702 | 74.9% | 0.1627 |
| NCAA tournament, ratings from zero | 535 | 69.5% | 0.1898 |
| NCAA tournament, carried in | 535 | 71.4% | 0.1856 |

The closing-spread favorite won 71.6% (Brier 0.1823) on the 26,468 of those games with a listed spread.

## What ships

- `ratings.js`: `buildRatings(results, params, prior)`. Without a prior nothing changes.
- `winModel.js`: `winModelFor(game, winRatings, prior)` gives the home team's win chance (margin spread 10.25 points).
- `priorRatings2026.js`: final 2025-26 ratings for 365 teams. Server only. Replace each November with `--dump`.
- The engine saves the model on each game (`byGame[].winModel`) and on the "most likely winner" row (`bet_score_components.winModel = { p, margin, v }`), beside the market's `winChance`.

## In the live engine (ncaam-picks-v2.3.0, Dec 30, 2026)

`node scripts/ncaam/backtest.mjs --games <csv> --prior --homeOnly` on 23,683 home-floor games with a listed spread (2018-19 to 2022-23, 2025-26, 2026-27 to Dec 28):

| | Ratings from zero | Last season carried in |
| --- | --- | --- |
| Projection as a function of the line | 0.90 + 0.654 x line | 0.44 + 0.855 x line |
| Miss on the final margin (spread: 8.72) | 9.21 | 8.91 |
| Side against the spread, flatness undone | 11,549-11,805 with the new ratings | |
| Gaps of 8+ points | 441-461 | 63-55 |

- Every projection and lean is built from the carried ratings (`winProjection`); the ratings from zero stand in only if they are missing. `SIDE_SCALE` is refit, and no gap counts as strong: the 139-110 measured on two seasons did not hold on seven. A lean is a tracked opinion at 50%.
- Where books have the game, the "most likely winner" stays the market's team. When the model makes the other team likelier the call is flagged (`winModel.disagrees`, "Maximus disagrees" on the board). Replay: 1,917 of 26,827 games; the market's team won 1,057-860 (55.1%) against the 58.6% its spread implied.
- Where no book has a price on the winner, a featured game gets the model's call (`lowSignalReason: 'model_winner'`, `winModel.called`), tracked and graded, never recommended.
- `/api/picks/signals` grades all three under `tests.model_disagrees.ncaam`: `rest`, `flagged`, `no_line`.
- Ask Maximus reads the same ratings as the board.

## Next

Graded weekly against the market by the March Madness scorecard. It is the source for the bracket simulator (by Selection Sunday, Mar 14, 2027). Tested and not yet built: returning production, three-point luck, offensive rebounding, starters who sat out the last game, coach experience.
