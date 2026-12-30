/**
 * A locked pick against the number a reader can bet right now. Pure.
 *
 * A recommended pick is locked at the first line and price it was published
 * at, and that ticket is the one that gets graded. The books keep moving.
 * A reader who opens the card a day later cannot bet the locked number, so
 * the card has to say what is on offer now and whether it is still a bet.
 *
 *   status 'open'     the best number now is at least as good as the locked one
 *          'smaller'  it is worse, and still worth a bet: positive value at today's fair number and,
 *                     where the sport has one, still the engine's minimum edge on the market's line
 *          'gone'     it is worse, and no longer worth a bet
 *
 * "Now" is the best quote for the pick's side across the books the board
 * ships with the game (bookPrice.js), or the market consensus when the board
 * has no book prices.
 */

import { priceForReader, writeQuote } from './bookPrice.js';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const implied = (p) => (p > 0 ? 100 / (p + 100) : -p / (-p + 100));
const pct1 = (p) => `${(p * 100).toFixed(1)}%`;

/** A moneyline price has to be this much worse (implied chance) to count as moved. */
export const PRICE_MOVE_MIN = 0.01;

/** The pick's side at the market consensus: { line } or null. */
function consensusQuote(pick, c) {
  if (!c) return null;
  const type = pick.market?.type;
  const side = pick.selection?.side;
  if (type === 'runline' && isNum(c.spreadHome)) return { book: null, line: side === 'home' ? c.spreadHome : -c.spreadHome, price: null };
  if (type === 'total' && isNum(c.total)) return { book: null, line: c.total, price: null };
  if (type === 'moneyline' && isNum(c.moneyline?.[side])) return { book: null, line: null, price: c.moneyline[side] };
  return null;
}

/**
 * @param {object} pick   a board pick; only a pick with `lock` gets an answer
 * @param {Array}  books  the game's per-book prices (see bookPrice.js)
 * @param {object} [opts]
 * @param {object} [opts.consensus]  { spreadHome, total, moneyline } when there are no book prices
 * @param {(ticket:{line:number|null, price:number|null}) => ({win:number, ev:number|null}|null)} [opts.priceTicket]
 *        win chance (pushes left out) and expected value of the pick's side at a line and price, at today's fair number
 * @param {number} [opts.minEdge]  points the number now must still beat the consensus line by to stay a bet
 * @returns {null | { status:'open'|'smaller'|'gone', locked:object, now:object, points:number|null, win:number|null, need:number|null, ev:number|null, books:number }}
 */
export function liveNumber(pick, books = [], { consensus = null, priceTicket = null, minEdge = null } = {}) {
  const lock = pick?.lock;
  if (!lock || !pick.market?.type) return null;
  const type = pick.market.type;
  const r = priceForReader(pick, books);
  const now = r.best || consensusQuote(pick, consensus);
  if (!now) return null;
  const locked = { line: isNum(lock.line) ? lock.line : null, price: isNum(lock.price) ? lock.price : null, book: lock.book || null, at: lock.lockedAt || null };

  let points = null;
  let worse = false;
  if (type === 'moneyline') {
    if (!isNum(locked.price) || !isNum(now.price)) return null;
    worse = implied(now.price) - implied(locked.price) >= PRICE_MOVE_MIN;
  } else {
    if (!isNum(locked.line) || !isNum(now.line)) return null;
    // Points the reader gives up against the locked number: fewer points on a spread, a higher over, a lower under.
    points = type === 'total' && pick.selection?.side === 'over' ? now.line - locked.line : locked.line - now.line;
    worse = points > 0;
  }

  const priced = priceTicket ? priceTicket({ line: now.line, price: now.price ?? -110 }) : null;
  const win = isNum(priced?.win) ? priced.win : null;
  const ev = isNum(priced?.ev) ? priced.ev : null;
  const need = implied(now.price ?? -110);
  // With no way to price it, a worse number is treated as gone: the edge was the number.
  const market = consensusQuote(pick, consensus);
  const edge = points != null && isNum(market?.line)
    ? (type === 'total' && pick.selection?.side === 'over' ? market.line - now.line : now.line - market.line)
    : null;
  const clears = ev != null && ev >= 0 && (minEdge == null || edge == null || edge >= minEdge);
  const status = !worse ? 'open' : (clears ? 'smaller' : 'gone');
  return { status, locked, now, points, win, need, ev, books: r.books };
}

const pointsText = (n) => (n === 0.5 ? 'half a point' : n === 1 ? '1 point' : `${n} points`);

/**
 * The words for the card. `head` is the number to bet now; `body` says what
 * it is worth. Both are full sentences.
 */
export function liveNumberText(pick, live) {
  if (!live) return null;
  const quote = writeQuote(pick, live.now);
  const where = live.now.book ? ` at ${live.now.book}` : ' at the market consensus';
  const gap = live.points != null && live.points > 0 ? `, ${pointsText(live.points)} worse than we locked` : '';
  if (live.status === 'open') {
    return { head: `Still there: ${quote}${where}.`, body: 'That is as good as the number we locked.' };
  }
  const head = `${live.status === 'gone' ? 'The number has moved. ' : ''}Best now: ${quote}${where}${gap || (pick.market?.type === 'moneyline' ? ', a worse price than we locked' : '')}.`;
  if (live.status === 'smaller') {
    return { head, body: live.win != null ? `At that number it wins ${pct1(live.win)} of the time, still worth a bet.` : 'Still worth a bet at that number.' };
  }
  const why = live.win != null
    ? `At that number it wins ${pct1(live.win)} of the time and needs ${pct1(live.need)} to break even, so we would not bet it now.`
    : 'The edge was the locked number, so we would not bet it now.';
  return { head, body: `${why} Our record grades the locked ticket.` };
}

/** Sort key: picks a reader can still bet first, then the ones whose number is gone. */
export const liveRank = (live) => (live?.status === 'gone' ? 1 : 0);

/** A few words for a table row or a chip: null while the locked number is still on offer. */
export function liveNumberShort(pick, live) {
  if (!live || live.status === 'open') return null;
  const quote = writeQuote(pick, live.now);
  return `${live.status === 'gone' ? 'Number gone' : 'Line moved'}, best now ${quote}${live.now.book ? ` at ${live.now.book}` : ''}`;
}

/** What a saved slip keeps about the number on offer when the pick was saved. */
export function liveForSlip(pick, live) {
  if (!live) return null;
  return {
    status: live.status,
    line: live.now.line, price: live.now.price, book: live.now.book,
    points: live.points,
    quote: writeQuote(pick, live.now),
  };
}
