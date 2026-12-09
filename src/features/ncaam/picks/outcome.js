/**
 * Outcome probabilities for men's college basketball. Pure.
 *
 * The question here is "how likely is this ticket to win?", not "does one
 * book pay more than the others". Two things move that chance:
 *
 * 1. The number you get. The market's consensus spread and total (every
 *    book, de-vigged, see market.js) are the best estimate of the final
 *    margin and total there is. A spread or total that sits a point or two
 *    off that consensus at one book wins more often than the consensus
 *    number does. That is a likelier outcome, not a bigger payout, and it
 *    is the only thing that has worked in our own graded picks:
 *    spreads and totals taken at a better number than the market went
 *    128-96 (57.1%) from Nov 30 to Dec 7, 2026, and beat the closing line
 *    by 1.3 points on average. A better moneyline price does not change
 *    whether the team wins; those picks went 12-13 and are no longer made.
 *
 * 2. Maximus ratings, when they are far from the line. Replayed on 8,982
 *    games with closing spreads (2021-22 and 2022-23, sportsdataverse/ESPN),
 *    rating teams only on games already played, the ratings carry almost
 *    no information the close does not (weight 0.07). They also run flat:
 *    projection = 0.76 + 0.684 x line, so the raw side is the underdog in
 *    most games, which is why the leans went 74-99 this season. With that
 *    slope undone, gaps of 8+ points went 139-110 (55.8%); everything
 *    else 4,209-4,384 (49.0%). 249 games over two seasons is not enough to
 *    recommend a bet on (p about 0.06), so it only ranks leans.
 *
 * Every record is shrunk toward 50% by SHRINK_GAMES imaginary coin flips.
 * Rerun `node scripts/ncaam/backtest.mjs` after changing the ratings.
 */

export const SHRINK_GAMES = 100;

/** Ratings projection as a function of the closing line (scripts/ncaam/backtest.mjs). */
export const SIDE_SCALE = Object.freeze({ intercept: 0.76, slope: 0.684 });

export const CALIBRATION = Object.freeze({
  asOf: '2026-12-09',
  games: 8982,
  seasons: '2021-22, 2022-23',
  /** Side the ratings favour against the closing spread, by rescaled gap in points. Largest first. */
  side: Object.freeze([
    { min: 8, won: 139, lost: 110 },
    { min: 0, won: 4209, lost: 4384 },
  ]),
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A record as a probability, shrunk toward 50%, never below it: a losing bucket is a coin flip. */
export function shrunkProbability({ won, lost }, k = SHRINK_GAMES) {
  const n = won + lost;
  if (!n) return 0.5;
  return r3(Math.max(0.5, 0.5 + (won / n - 0.5) * (n / (n + k))));
}

/** Ratings margin (home minus away) with the ratings' flatness undone. */
export function calibratedMargin(margin, scale = SIDE_SCALE) {
  return isNum(margin) ? r1((margin - scale.intercept) / scale.slope) : null;
}

/**
 * The spread side the ratings favour and how often that side has covered.
 * @param {number} projectedMargin  ratings margin, home minus away
 * @param {number} spreadHome  consensus home line (-4.5 = home lays 4.5)
 */
export function ratingsSideOutcome(projectedMargin, spreadHome, cal = CALIBRATION) {
  const margin = calibratedMargin(projectedMargin);
  if (!isNum(margin) || !isNum(spreadHome)) return null;
  const gap = r1(margin - -spreadHome);
  if (gap === 0) return null;
  const bucket = cal.side.find((b) => Math.abs(gap) >= b.min) || cal.side[cal.side.length - 1];
  return {
    side: gap > 0 ? 'home' : 'away',
    prob: shrunkProbability(bucket),
    gap,
    margin,
    record: { won: bucket.won, lost: bucket.lost },
    strong: bucket.min > 0,
  };
}

/** Chance a ticket wins with pushes set aside: win / (win + lose). */
export function winChance(probs) {
  if (!probs || !(probs.win + probs.lose > 0)) return null;
  return r3(probs.win / (probs.win + probs.lose));
}

/** "139-110 (55.8%)" */
export function recordText({ won, lost }) {
  const n = won + lost;
  return `${won}-${lost}${n ? ` (${((100 * won) / n).toFixed(1)}%)` : ''}`;
}
