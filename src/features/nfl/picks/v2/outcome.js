/**
 * Outcome probabilities. Pure.
 *
 * The question this module answers is "how likely is this outcome?", not
 * "is one book's price better than the others". Each spread and total gets
 * the side the data favours and a calibrated chance that it wins: how often
 * games like it have gone that way against the closing line, 2011 to 2025.
 *
 * The inputs are the ratings projection (team strength, quarterbacks, rest,
 * home field, roof, wind and cold) and the forecast wind. The records below
 * come from `node scripts/nfl/backtest.mjs --calibrate`, which replays 4,096
 * games, rating each week only on games already played. Rerun it after any
 * change to the ratings and paste its output here.
 *
 * What the backtest says, plainly: when the ratings and the line are within
 * a few points of each other, the line is right about half the time either
 * way. The edges are at the extremes: a projection 5+ points off the spread,
 * a projection 4+ points off the total, and 10+ mph of wind outdoors. Every
 * record is shrunk toward 50% by SHRINK_GAMES of imaginary coin flips, so a
 * small sample cannot claim a big number.
 */

/** Imaginary 50/50 games added to every record before it becomes a probability. */
export const SHRINK_GAMES = 100;

/**
 * The ratings run "flat": in lopsided games they make the favourite smaller
 * than the market does (model margin = 0.33 + 0.741 x closing margin), so
 * the raw projection takes the underdog in 77% of games and 92% of games
 * with a spread of 9 or more. Undoing that slope before measuring the gap
 * brings the underdog share to about half and keeps the signal.
 */
export const SIDE_SCALE = Object.freeze({ intercept: 0.33, slope: 0.741 });

/**
 * Records of the side the data favours, against the closing line, 2011-2025.
 * `min` is the smallest gap in points for the bucket; buckets are checked
 * largest first.
 */
export const CALIBRATION = Object.freeze({
  asOf: '2026-12-06',
  games: 4096,
  side: Object.freeze([
    { min: 5, won: 123, lost: 106 },
    { min: 0, won: 1868, lost: 1895 },
  ]),
  total: Object.freeze([
    { min: 5, won: 59, lost: 40 },
    { min: 4, won: 88, lost: 79 },
    { min: 0, won: 1858, lost: 1859 },
  ]),
  /** Unders in 10+ mph sustained wind, outdoors, split by whether the projection also says under. */
  windUnder: Object.freeze({
    minMph: 10,
    modelAgrees: { won: 341, lost: 253 },
    modelDisagrees: { won: 192, lost: 157 },
  }),
});

/**
 * Which of the records above are strong enough to recommend a bet on.
 *
 * v3.1.0 (Dec 26, 2026 audit): the 5+ point spread gap is 123-106. A coin
 * produces a record that good about one time in seven, so it is not evidence
 * of an edge, and its first two live picks were both big home underdogs that
 * lost by three scores. A 6 or 7 point disagreement with the NFL market is
 * far more often something the ratings are missing than a market mistake.
 * The spread gap is now a lean: tagged, saved and graded every week, and it
 * can come back when its record says so. Wind unders (z about 3.6 over 900+
 * games, and steady in every era) and the 5+ point totals gap stay picks.
 */
export const RECOMMEND = Object.freeze({ spreadGap: false, totalGap: true, windUnder: true });

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

/** A won-lost record as a probability, shrunk toward 50%. Never below 50%: a losing bucket is a coin flip, not a reason to flip sides. */
export function shrunkProbability({ won, lost }, k = SHRINK_GAMES) {
  const n = won + lost;
  if (!n) return 0.5;
  return r3(Math.max(0.5, 0.5 + (won / n - 0.5) * (n / (n + k))));
}

function bucketFor(list, gap) {
  return list.find((b) => Math.abs(gap) >= b.min) || list[list.length - 1];
}

/** Projection margin (home minus away) with the ratings' flatness undone. */
export function calibratedMargin(margin, scale = SIDE_SCALE) {
  return isNum(margin) ? r1((margin - scale.intercept) / scale.slope) : null;
}

/**
 * The spread side the data favours.
 * @param {{ projection:object, consensus:object }} e   engine block
 * @returns {{ side:'home'|'away', prob:number, gap:number, record:{won,lost}, margin:number }|null}
 */
export function spreadOutcome(e, cal = CALIBRATION) {
  const margin = calibratedMargin(e?.projection?.margin);
  const market = isNum(e?.consensus?.fairMargin) ? e.consensus.fairMargin
    : isNum(e?.consensus?.spreadHome) ? -e.consensus.spreadHome : null;
  if (!isNum(margin) || !isNum(market)) return null;
  const gap = r1(margin - market);
  const bucket = bucketFor(cal.side, gap);
  return {
    side: gap >= 0 ? 'home' : 'away',
    prob: shrunkProbability(bucket),
    gap,
    margin,
    record: { won: bucket.won, lost: bucket.lost },
    strong: bucket.min > 0,
    recommend: bucket.min > 0 && RECOMMEND.spreadGap,
  };
}

/**
 * The total side the data favours. Outdoors in 10+ mph wind that is the
 * Under, whatever the projection says; the projection agreeing makes it
 * likelier.
 * @returns {{ side:'over'|'under', prob:number, gap:number, record:{won,lost}, driver:'wind'|'ratings' }|null}
 */
export function totalOutcome(e, cal = CALIBRATION) {
  const total = e?.projection?.total;
  const market = isNum(e?.consensus?.fairTotal) ? e.consensus.fairTotal : e?.consensus?.total;
  if (!isNum(total) || !isNum(market)) return null;
  const gap = r1(total - market);
  const wind = e?.env?.indoor === false && isNum(e?.env?.wind) ? e.env.wind : null;
  if (isNum(wind) && wind >= cal.windUnder.minMph) {
    const rec = gap < 0 ? cal.windUnder.modelAgrees : cal.windUnder.modelDisagrees;
    return { side: 'under', prob: shrunkProbability(rec), gap, record: { ...rec }, driver: 'wind', wind, strong: true, recommend: RECOMMEND.windUnder, modelAgrees: gap < 0 };
  }
  const bucket = bucketFor(cal.total, gap);
  return {
    side: gap >= 0 ? 'over' : 'under',
    prob: shrunkProbability(bucket),
    gap,
    record: { won: bucket.won, lost: bucket.lost },
    driver: 'ratings',
    strong: bucket.min > 0,
    recommend: bucket.min > 0 && RECOMMEND.totalGap,
  };
}

/** Straight-up winner: the side the market (plus validated adjustments) makes likelier to win. */
export function winnerOutcome(e) {
  const p = e?.fair?.homeWin ?? e?.consensus?.fairHomeWin;
  if (!isNum(p)) return null;
  return p >= 0.5 ? { side: 'home', prob: r3(p) } : { side: 'away', prob: r3(1 - p) };
}

/** "123-106 (53.7%)" */
export function recordText({ won, lost }) {
  const n = won + lost;
  return `${won}-${lost}${n ? ` (${((100 * won) / n).toFixed(1)}%)` : ''}`;
}
