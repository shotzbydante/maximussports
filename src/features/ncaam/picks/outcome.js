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
 * 2. Maximus ratings, against the line. Replayed on 23,683 home-floor games
 *    with a listed spread (2018-19 to 2022-23, 2025-26 and 2026-27 to Dec 28,
 *    sportsdataverse/ESPN), rating teams only on games already played:
 *
 *    - The ratings that start each team from last season's (winModel.js, behind
 *      the leans from v2.3.0) track the line far better than the ones that
 *      start from zero: projection = 0.44 + 0.855 x line (was 0.90 + 0.654),
 *      correlation 0.96 (was 0.92), miss on the final margin 8.9 points
 *      (was 9.2; the spread itself misses by 8.7).
 *    - Neither beats the spread. The side the ratings like, with their
 *      flatness undone, covered 11,549-11,805 (49.5%). Gaps of 8+ points went
 *      63-55, and 441-461 with the old ratings: the 139-110 measured on two
 *      seasons in Dec 2026 did not hold on seven, so no gap counts as strong.
 *
 *    So a lean is a tracked opinion at 50%, ranked by its gap, never a pick.
 *
 * Every record is shrunk toward 50% by SHRINK_GAMES imaginary coin flips.
 * Rerun `node scripts/ncaam/backtest.mjs --prior --homeOnly` after changing the ratings.
 */

export const SHRINK_GAMES = 100;

/** Ratings projection as a function of the closing line (scripts/ncaam/backtest.mjs --prior --homeOnly). */
export const SIDE_SCALE = Object.freeze({ intercept: 0.44, slope: 0.855 });

/** The same for the ratings that start from zero, used only when the carried ratings are missing. */
export const SIDE_SCALE_PLAIN = Object.freeze({ intercept: 0.9, slope: 0.654 });

export const CALIBRATION = Object.freeze({
  asOf: '2026-12-29',
  games: 23683,
  seasons: '2018-19 to 2022-23, 2025-26, 2026-27',
  /** Side the ratings favour against the listed spread, by rescaled gap in points. Largest first. */
  side: Object.freeze([
    { min: 0, won: 11549, lost: 11805 },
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
 * @param {object} [cal]  cover records by gap
 * @param {object} [scale]  SIDE_SCALE for the ratings the margin came from
 */
export function ratingsSideOutcome(projectedMargin, spreadHome, cal = CALIBRATION, scale = SIDE_SCALE) {
  const margin = calibratedMargin(projectedMargin, scale);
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
