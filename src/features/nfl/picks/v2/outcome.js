/**
 * Outcome probabilities. Pure.
 *
 * The question this module answers is "how likely is this outcome?", not
 * "is one book's price better than the others". Each spread and total gets
 * the side the data favours and a calibrated chance that it wins: how often
 * games like it have gone that way against the closing line.
 *
 * The inputs are the ratings projection (team strength, quarterbacks, rest,
 * home field, roof, wind and cold) and the forecast wind. The records below
 * come from `node scripts/nfl/backtest.mjs --from 2006 --to 2026 --calibrate`,
 * which replays 5,671 games, rating each week only on games already played.
 * Rerun it after any change to the ratings and paste its output here.
 *
 * What the replay says, plainly (Dec 30, 2026 audit): the closing line is
 * more accurate than the projection (it misses the margin by 10.19 points a
 * game, we miss by 10.39) and no projection gap of any size beats it.
 * Spread gaps of 5+ points are 159-149, and 64-62 since 2020. Total gaps of
 * 5+ points are 93-77, but 31-32 since 2020 and 6-15 in 2026. Both are
 * leans. The one record that holds is the Under outdoors in 10+ mph of
 * wind, and only while the market has not already moved: 236-167 when the
 * total had not dropped a point from its opener, 170-156 when it had
 * (2011 to 2021, the seasons with opening lines on file).
 *
 * Every record is shrunk toward 50% by SHRINK_GAMES of imaginary coin
 * flips, so a small sample cannot claim a big number.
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
export const SIDE_SCALE = Object.freeze({ intercept: 0.22, slope: 0.748 });

/**
 * Records of the side the data favours, against the closing line, 2006-2026.
 * `min` is the smallest gap in points for the bucket; buckets are checked
 * largest first.
 */
export const CALIBRATION = Object.freeze({
  asOf: '2026-12-30',
  games: 5671,
  side: Object.freeze([
    { min: 5, won: 159, lost: 149 },
    { min: 0, won: 2623, lost: 2595 },
  ]),
  total: Object.freeze([
    { min: 5, won: 93, lost: 77 },
    { min: 4, won: 127, lost: 111 },
    { min: 0, won: 2568, lost: 2514 },
  ]),
  /** Unders in 10+ mph sustained wind, outdoors, split by whether the projection also says under. */
  windUnder: Object.freeze({
    minMph: 10,
    modelAgrees: { won: 452, lost: 347 },
    modelDisagrees: { won: 283, lost: 246 },
    /**
     * The same unders split by what the market had already done (2011-2021, opening lines
     * from the Sportsbook Review archive): `steady` is a total that had not dropped
     * `dropPoints` from its opener, `dropped` is one that had.
     */
    dropPoints: 1,
    steady: { won: 236, lost: 167 },
    dropped: { won: 170, lost: 156 },
  }),
});

/**
 * Which of the records above are strong enough to recommend a bet on.
 *
 * v3.1.0 (Dec 26, 2026 audit): the 5+ point spread gap became a lean.
 * v3.2.0 (Dec 30, 2026 audit): so did the 5+ point totals gap. Over 21
 * seasons it is 93-77, which a coin does about one time in nine, and it is
 * 31-32 since 2020. Wind unders stay picks, but only when the total has not
 * already dropped a point from its opening number (see windUnder above):
 * once it has, the market has priced the wind and the under is a coin flip.
 * Each is still tagged, saved and graded, and can come back when its record says so.
 */
export const RECOMMEND = Object.freeze({ spreadGap: false, totalGap: false, windUnder: true });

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
 * @param {{ open?:number|null }} [ctx]  the game's opening total, when we have one
 * @returns {{ side:'over'|'under', prob:number, gap:number, record:{won,lost}, driver:'wind'|'ratings' }|null}
 */
export function totalOutcome(e, cal = CALIBRATION, { open = null } = {}) {
  const total = e?.projection?.total;
  const market = isNum(e?.consensus?.fairTotal) ? e.consensus.fairTotal : e?.consensus?.total;
  if (!isNum(total) || !isNum(market)) return null;
  const gap = r1(total - market);
  const wind = e?.env?.indoor === false && isNum(e?.env?.wind) ? e.env.wind : null;
  if (isNum(wind) && wind >= cal.windUnder.minMph) {
    const rec = gap < 0 ? cal.windUnder.modelAgrees : cal.windUnder.modelDisagrees;
    // v3.2.0: has the market already priced the wind? Measured on the posted total against its opener.
    const posted = isNum(e?.consensus?.total) ? e.consensus.total : market;
    const drop = isNum(open) ? r1(open - posted) : null;
    const moved = drop == null ? 'unknown' : drop >= cal.windUnder.dropPoints ? 'dropped' : 'steady';
    return {
      side: 'under', prob: shrunkProbability(rec), gap, record: { ...rec }, driver: 'wind', wind, strong: true,
      recommend: RECOMMEND.windUnder && moved === 'steady', modelAgrees: gap < 0,
      moved, drop, open: isNum(open) ? open : null,
      moveRecord: moved === 'dropped' ? { ...cal.windUnder.dropped } : moved === 'steady' ? { ...cal.windUnder.steady } : null,
    };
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
