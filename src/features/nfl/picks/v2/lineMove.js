/**
 * Where a locked pick's number stands against the market now. Pure.
 *
 * A recommended pick is locked at one sportsbook's line and price. Pro
 * members get an email at that moment. This compares the locked number with
 * the market consensus now and reports it only when the locked number is
 * still the better one for the bettor: the honest version of "this is what
 * the alert was worth". When the market has moved the other way, or not
 * at all, there is nothing to show.
 *
 * The gap can be movement since the lock, or the edge the pick was locked
 * on in the first place (one book paying more than the rest). The wording
 * built on this ("the market is +5.5 now") is true either way.
 */

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const signed = (n) => (n === 0 ? 'PK' : n > 0 ? `+${n}` : `${n}`);
const odds = (n) => (n > 0 ? `+${n}` : `${n}`);
/** Implied probability of an American price. */
const implied = (p) => (p > 0 ? 100 / (p + 100) : -p / (-p + 100));

/** Smallest gap worth saying out loud. */
export const MOVE_MIN = { points: 0.5, implied: 0.01 };

/**
 * @param {object} args
 * @param {'runline'|'total'|'moneyline'} args.market
 * @param {'home'|'away'|'over'|'under'} args.side
 * @param {number|null} args.line   the locked line, from the picked side (spread) or the total
 * @param {number|null} args.price  the locked American price
 * @param {{ spreadHome?:number, total?:number, moneyline?:{home:number, away:number} }} args.consensus
 * @returns {null | { locked:string, now:string, gap:number, unit:'points'|'price' }}
 */
export function lineMove({ market, side, line, price, consensus } = {}) {
  const c = consensus || {};
  if (market === 'runline') {
    if (!isNum(line) || !isNum(c.spreadHome) || (side !== 'home' && side !== 'away')) return null;
    const now = side === 'home' ? c.spreadHome : -c.spreadHome;
    const gap = line - now; // more points for the picked side is better
    return gap >= MOVE_MIN.points ? { locked: signed(line), now: signed(now), gap, unit: 'points' } : null;
  }
  if (market === 'total') {
    if (!isNum(line) || !isNum(c.total) || (side !== 'over' && side !== 'under')) return null;
    const gap = side === 'over' ? c.total - line : line - c.total; // a lower over or a higher under is better
    const word = side === 'over' ? 'Over' : 'Under';
    return gap >= MOVE_MIN.points ? { locked: `${word} ${line}`, now: `${c.total}`, gap, unit: 'points' } : null;
  }
  if (market === 'moneyline') {
    const now = c.moneyline?.[side];
    if (!isNum(price) || !isNum(now) || price === 0 || now === 0) return null;
    const gap = implied(now) - implied(price); // a longer price for the same side is better
    return gap >= MOVE_MIN.implied ? { locked: odds(price), now: odds(now), gap: Math.round(gap * 1000) / 1000, unit: 'price' } : null;
  }
  return null;
}
