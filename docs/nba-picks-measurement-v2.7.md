# NBA picks 2.7.0: prices, closing line, locked picks, tier 3 totals

December 1, 2026. Follows the cross-sport audit of the same date.

## What changed

**Measurement (no pick is chosen differently because of these)**

- **Price on every pick.** Spreads and totals were stored with no price, so
  units had to be guessed at -110. The odds feed now keeps the middle price
  on each side across the books that post the consensus number, and the
  pick carries it. `picks.book` records the source, e.g. `Consensus (7 books)`.
- **Units.** The settle cron writes `pick_results.units`: one unit staked
  at the stored price, -110 where none was stored.
- **Closing line.** The board was only built when someone opened it, so the
  last stored line for a game was a median nine hours before tip-off. A new
  cron (`/api/cron/nba/close-lines`, every ten minutes) takes a snapshot in
  the last 20 minutes before each tip and is idle the rest of the time. A
  snapshot more than an hour old at tip-off is not used.
- **Closing-line value.** At settle, each pick of record gets
  `closing_line`, `clv_points` (points better or worse than the close) and
  `clv_ev` (expected profit per unit of the stored ticket against the
  closing fair number). See `src/features/nba/picks/v2/closingValue.js`.
  The spreads used (12 points for the margin, 18 for the total) are working
  values, not fitted on our own closing lines yet.
- **Locked picks.** The first time a pick is recommended, its row is marked
  `locked_at`. That row is the ticket of record for its game and market:
  the side, line and price as first published. Before this, the row graded
  was whichever build of the day scored highest, and a pick that flipped
  sides during the day was graded on both sides.

**The one change to what is recommended**

- **Tier 3 totals are tracked, not recommended.** Through November 30 they
  were 9-13 as recommended picks, against 19-9 for totals in tiers 1 and 2.
  Tier 3 team picks are not affected. `config.hero.tier3Totals: true`
  restores the old behaviour.

## Not changed

- NBA team picks, moneylines, and totals in tiers 1 and 2.
- The proposed "hold a pick when its top signal points the other way" was
  not built for the NBA. On a second look the NBA's top signal is one label
  per game ("Market edge (home)"), attached to totals as well, so most of
  the mismatches counted in the audit were totals, which have no home or
  away side. Recommended NBA side picks against that label are 3-4.

## Where to look

- `picks` rows from December 2 on: `price_american`, `book`, `locked_at`,
  `closing_line`, `clv_points`, `clv_ev`.
- `/api/nba/picks/built` → `_debug.persisted.locked`, `_debug.lineSnapshots`.
