/**
 * Score distributions and bet pricing for men's college basketball. Pure.
 *
 * College basketball margins have no key numbers the way football does, so
 * the final margin and the final total are each a normal curve around the
 * market's own number, cut into whole points so a whole-number line can
 * push. Every probability is split into win / push / lose.
 *
 * The two spreads below were measured on Dec 30, 2026 against closing lines
 * from 2011-12 to 2026-27: 72,829 spreads (11.04) and 57,092 totals (16.8).
 * The total's was 13.5 until ncaam-picks-v2.4.0, a guess, and it made a
 * better number on a total look more valuable than it is. Measured: a total
 * a point and a half better than the close wins 53.6%, two points 54.8%; a
 * spread one point better 54.0%, a point and a half 55.9%.
 */

import { normalCdf } from '../../nfl/picks/nflModel.js';
import {
  impliedProb, payout, devig, devigPower, probToAmerican, expectedValue, unitsFor,
} from '../../nfl/picks/v2/distribution.js';

export { impliedProb, payout, devig, devigPower, probToAmerican, expectedValue, unitsFor };

export const DIST = Object.freeze({
  /** Std dev of the final margin around the closing spread. */
  marginSd: 11.0,
  /** Std dev of the final total around the closing total. */
  totalSd: 16.8,
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const isWhole = (v) => Math.abs(v - Math.round(v)) < 1e-9;

/**
 * Chance a score `x` (whole points, normal around `mean`) lands above,
 * on, or below a line. A half-point line cannot be landed on.
 */
function split(mean, sd, line) {
  const half = isWhole(line) ? 0.5 : 0;
  const above = 1 - normalCdf((line + half - mean) / sd);
  const below = normalCdf((line - half - mean) / sd);
  return { above, on: Math.max(0, 1 - above - below), below };
}

/**
 * Win / push / lose for a spread bet.
 * @param {number} mean  expected home margin (home minus away)
 * @param {number} homeLine  the home team's line (-3.5 means home lays 3.5)
 * @param {'home'|'away'} side
 */
export function spreadProbs(mean, homeLine, side = 'home', sd = DIST.marginSd) {
  // Home covers when its margin is above -homeLine.
  const s = split(mean, sd, -homeLine);
  return side === 'home'
    ? { win: s.above, push: s.on, lose: s.below }
    : { win: s.below, push: s.on, lose: s.above };
}

/** Win / push / lose for an over or an under at `line`. */
export function totalProbs(mean, line, side = 'over', sd = DIST.totalSd) {
  const s = split(mean, sd, line);
  return side === 'over'
    ? { win: s.above, push: s.on, lose: s.below }
    : { win: s.below, push: s.on, lose: s.above };
}

/** Chance the home team wins outright. Overtime settles a tie, so there is no push. */
export function homeWinProb(mean, sd = DIST.marginSd) {
  return 1 - normalCdf((0 - mean) / sd);
}

function bisect(fn, target, lo, hi) {
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (fn(mid) < target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** The expected home margin a book's spread and both prices imply. */
export function fairMarginFromSpread({ line, homePrice, awayPrice }) {
  if (!isNum(line)) return null;
  const fair = devig(homePrice, awayPrice);
  const target = fair ? fair.a : 0.5;
  const share = (m) => { const p = spreadProbs(m, line, 'home'); return p.win / (p.win + p.lose); };
  return bisect(share, target, -line - 10, -line + 10);
}

/** The expected total a book's number and both prices imply. */
export function fairTotalFromLine({ line, overPrice, underPrice }) {
  if (!isNum(line)) return null;
  const fair = devig(overPrice, underPrice);
  const target = fair ? fair.a : 0.5;
  const share = (m) => { const p = totalProbs(m, line, 'over'); return p.win / (p.win + p.lose); };
  return bisect(share, target, line - 10, line + 10);
}
