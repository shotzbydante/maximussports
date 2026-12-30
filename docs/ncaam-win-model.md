# NCAAM win model, in shadow (Dec 30, 2026)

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
- The engine saves the model on each game (`byGame[].winModel`) and on the "most likely winner" row (`bet_score_components.winModel = { p, margin, v }`), beside the market's `winChance`. No pick, lean, tier or page reads it.

## Next

Graded weekly against the market by the March Madness scorecard. After three weeks of live results in line with the replay it becomes the source for games with no line and for the bracket simulator. Tested and not yet built: returning production, three-point luck, offensive rebounding, starters who sat out the last game, coach experience.
