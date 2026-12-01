/**
 * Closing-line value for a stored NBA pick. Pure.
 *
 * The win-loss record takes months to say anything. Whether a pick beat the
 * number the market closed at says something within weeks, so every NBA
 * pick now carries it, as NFL picks do.
 *
 * The final margin and the final total are each treated as a normal curve
 * around the market's closing number, cut into whole points so a
 * whole-number line can push. The two spreads below are working values for
 * the 2026-27 season, not yet fitted on our own closing lines; fit them
 * once a few hundred games have closed.
 */

import { normalCdf } from '../../../nfl/picks/nflModel.js';
import { devig, expectedValue } from '../../../nfl/picks/v2/distribution.js';

export const NBA_DIST = Object.freeze({
  /** Std dev of the final margin around the closing spread. */
  marginSd: 12.0,
  /** Std dev of the final total around the closing total. */
  totalSd: 18.0,
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
function num(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
const r3 = (v) => (isNum(v) ? Math.round(v * 1000) / 1000 : null);
const isWhole = (v) => Math.abs(v - Math.round(v)) < 1e-9;

/** Win / push / lose that a normal outcome lands above `threshold`. */
function above(mean, sd, threshold) {
  if (isWhole(threshold)) {
    const win = 1 - normalCdf((threshold + 0.5 - mean) / sd);
    const lose = normalCdf((threshold - 0.5 - mean) / sd);
    return { win, push: Math.max(0, 1 - win - lose), lose };
  }
  const win = 1 - normalCdf((threshold - mean) / sd);
  return { win, push: 0, lose: 1 - win };
}
const flip = (p) => ({ win: p.lose, push: p.push, lose: p.win });

/** The mean that puts `share` of the no-push outcomes above `threshold`. */
function meanFor(share, sd, threshold) {
  let lo = threshold - 4 * sd, hi = threshold + 4 * sd;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const p = above(mid, sd, threshold);
    const s = p.win + p.lose > 0 ? p.win / (p.win + p.lose) : 0.5;
    if (s < share) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The market's fair numbers at the close.
 * @param {object} close { spreadHome, total, spreadPrices:{home,away}, totalPrices:{over,under}, mlHome, mlAway }
 */
export function fairAtClose(close) {
  if (!close) return { margin: null, total: null, homeWin: null };
  const spreadHome = num(close.spreadHome), total = num(close.total);
  let margin = null, fairTotal = null, homeWin = null;
  if (isNum(spreadHome)) {
    const fair = devig(num(close.spreadPrices?.home), num(close.spreadPrices?.away));
    // Home covers when its margin is above -spreadHome.
    margin = meanFor(fair ? fair.a : 0.5, NBA_DIST.marginSd, -spreadHome);
  }
  if (isNum(total)) {
    const fair = devig(num(close.totalPrices?.over), num(close.totalPrices?.under));
    fairTotal = meanFor(fair ? fair.a : 0.5, NBA_DIST.totalSd, total);
  }
  const ml = devig(num(close.mlHome), num(close.mlAway));
  if (ml) homeWin = ml.a;
  return { margin, total: fairTotal, homeWin };
}

/** Win / push / lose for a stored ticket against the closing fair numbers. */
export function ticketProbs({ market, side, line, fair }) {
  if (!fair) return null;
  if (market === 'runline') {
    if (!isNum(fair.margin) || !isNum(line)) return null;
    // The ticket's side covers when the home margin clears its own line.
    const home = above(fair.margin, NBA_DIST.marginSd, side === 'home' ? -line : line);
    return side === 'home' ? home : flip(home);
  }
  if (market === 'total') {
    if (!isNum(fair.total) || !isNum(line)) return null;
    const over = above(fair.total, NBA_DIST.totalSd, line);
    return side === 'over' ? over : flip(over);
  }
  if (market === 'moneyline') {
    if (!isNum(fair.homeWin)) return null;
    const win = side === 'home' ? fair.homeWin : 1 - fair.homeWin;
    return { win, push: 0, lose: 1 - win };
  }
  return null;
}

/**
 * Closing-line value for one stored pick.
 * @param {object} pick  a `picks` row: market_type, selection_side, line_value, price_american
 * @param {object} close the last snapshot before tip-off (see fairAtClose)
 * @returns {{ closingLine:number|null, clvPoints:number|null, clvEv:number|null }}
 *   clvPoints: points better (+) or worse (-) than the close; null for moneylines.
 *   clvEv: expected profit per unit of the stored ticket against the closing fair number.
 */
export function closingValue(pick, close) {
  const empty = { closingLine: null, clvPoints: null, clvEv: null };
  if (!pick || !close) return empty;
  const market = pick.market_type, side = pick.selection_side;
  const line = num(pick.line_value);
  // A spread or total stored before prices were kept is valued at -110.
  const price = num(pick.price_american) ?? (market === 'moneyline' ? null : -110);
  const probs = ticketProbs({ market, side, line, fair: fairAtClose(close) });
  const clvEv = probs && isNum(price) ? r3(expectedValue(probs, price)) : null;

  let closingLine = null, clvPoints = null;
  const spreadHome = num(close.spreadHome), total = num(close.total);
  if (market === 'runline' && isNum(spreadHome) && isNum(line)) {
    closingLine = side === 'home' ? spreadHome : -spreadHome;
    clvPoints = r3(line - closingLine);              // more points than the close is good
  } else if (market === 'total' && isNum(total) && isNum(line)) {
    closingLine = total;
    clvPoints = r3(side === 'over' ? closingLine - line : line - closingLine);
  }
  return { closingLine, clvPoints, clvEv };
}

/**
 * Whether a pick's closing value can be worked out yet: the closing line
 * does not exist until the game has started.
 */
export function closingValueDue(pick, now = Date.now()) {
  if (!pick || pick.clv_ev != null || pick.clv_points != null) return false;
  const tip = Date.parse(pick.start_time || '');
  return Number.isFinite(tip) && tip <= now;
}
