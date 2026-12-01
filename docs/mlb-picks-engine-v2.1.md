# MLB picks engine 2.1.0: recommended picks come from the price

December 1, 2026. Built in the off-season; nothing here runs until the
2027 schedule has odds. **Check it against live odds in spring training
before opening day** (see "Before opening day").

## Why

The 2026 record, from stored picks (one per game, market and side):

- 2,886 picks, about 15 a day. Moneylines, the only market with a stored
  price, lost 9.5 units on 826 decided picks.
- The model's win probability averaged 92% against a market at 56%. Its
  highest-conviction picks did worse than the middle of the scale.
- Tier 3 was 531-526.
- The "Market edge" input was the market's own moneyline put through a
  basketball-sized spread conversion, added to the away side whatever its
  sign. It led the reasons on most picks; those went 571-623.
- Only the home moneyline came from the books. The away price was
  estimated, and run lines and totals had no price at all.

So the model's opinion was not worth a recommendation, and the record
could not be measured properly.

## What changed

**Recommended picks.** A pick is recommended only when a sportsbook pays
more than the market's fair price for the side the model already takes:

1. The odds feed keeps every book's quote. For each market the fair price
   is the middle price across books with the vig removed, compared only
   between books posting the same number.
2. Expected return = fair probability x the best book's payout, less the
   chance of losing. At least +2.5% to recommend; +4% is the top tier.
3. Held to tracking when: fewer than four books post the bet, the price is
   outside -250 to +250, the gap is over +10% (more often a stale price
   than value), or the model's strongest input favours the other team.
4. At most five recommended picks a day, one per game, best return first.
5. There is no third tier.

**Leans.** Every side the model takes is stored and graded as a tracking
pick at the market's middle price, with the reason it was not recommended.

**Model inputs.** The "Market edge" input has zero weight and no longer
appears in the reasons.

**Prices.** Both moneyline prices, and run-line and total prices, are real.
A recommended pick stores the book and its price; a lean stores the
consensus price.

Settings are in `MLB_PRICE_GATE` (`src/features/mlb/picks/v2/priceEdge.js`);
`config.priceGate` overrides any of them.

## What this does not claim

No part of the model has been shown to beat the market. The gate does not
depend on it: a recommended pick needs a price better than the market's
own fair price. The threshold values are the NFL's, not fitted on baseball.
The audit of December 1 said picks led by "Projected wins" were up 32
units; that figure relied on run lines priced at an assumed -110 and does
not hold. On moneylines, projected-wins picks were about break-even.

## Before opening day

- Open `/api/mlb/picks/built` once spring-training odds are posted and
  check `meta.heldReasons` and the number of recommended picks a day.
- Check the MLB pages with zero recommended picks: they fall back to the
  lower-confidence coverage list, which is unchanged.
- Leans are now stored (tier `tracking`). The scorecard already splits
  recommended from tracking; confirm the MLB record shown is recommended
  picks only.
- Not built yet for MLB: pick locking and closing-line value, as the NBA
  and NFL have. Do that with live odds to test against.
