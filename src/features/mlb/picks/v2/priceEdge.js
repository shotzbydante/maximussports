/**
 * MLB price edge (engine 2.1.0). Pure.
 *
 * Through the 2026 season the engine recommended any side its own model
 * liked. The model's win probability averaged 92% against a market at 56%,
 * its confidence scores carried no information, and about 15 picks a day
 * went out at a loss of roughly the bookmaker's margin. So the model no
 * longer decides what is recommended.
 *
 * A pick is recommended only when a sportsbook is paying more than the
 * market's own fair price: the middle price across books with the margin
 * removed. This is the NFL design. The model still picks a side on every
 * game; those are leans, tracked and graded, never recommended.
 */

import { devig, devigPower, payout } from '../../../nfl/picks/v2/distribution.js';

export const MLB_PRICE_GATE = Object.freeze({
  /** Expected profit per unit needed to recommend a pick. */
  minEv: 0.025,
  /** Expected profit per unit for the top tier. */
  topEv: 0.04,
  /** A gap this large is more often a stale or mistaken price than value. */
  maxEv: 0.10,
  /** Fewest books that must post the bet for the middle price to mean anything. */
  minBooks: 4,
  /** Prices outside this range are not recommended. */
  minPrice: -250,
  maxPrice: 250,
  /** Most recommended picks in a day, and on one game. */
  maxPerDay: 5,
  maxPerGame: 1,
});

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }
const r4 = (v) => (isNum(v) ? Math.round(v * 10000) / 10000 : null);

/** The middle price across books, taken on win probability. */
export function medianAmerican(prices) {
  const list = (prices || []).filter((a) => isNum(a) && a !== 0);
  if (list.length === 0) return null;
  const probs = list.map((a) => (a < 0 ? -a / (-a + 100) : 100 / (a + 100))).sort((x, y) => x - y);
  const mid = Math.floor(probs.length / 2);
  const p = probs.length % 2 ? probs[mid] : (probs[mid - 1] + probs[mid]) / 2;
  if (!(p > 0 && p < 1)) return null;
  return Math.round(p >= 0.5 ? -(p / (1 - p)) * 100 : ((1 - p) / p) * 100);
}

/** The number most books post. Ties go to the one nearest the middle. */
export function consensusPoint(points) {
  const list = (points || []).filter(isNum);
  if (list.length === 0) return null;
  const counts = new Map();
  for (const p of list) counts.set(p, (counts.get(p) || 0) + 1);
  const sorted = [...list].sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)];
  let best = null;
  for (const [p, n] of counts) {
    if (!best || n > best.n || (n === best.n && Math.abs(p - mid) < Math.abs(best.p - mid))) best = { p, n };
  }
  return best.p;
}

/**
 * Price a two-way market from each book's quote.
 *
 * @param {Array}  quotes  [{ book, [a]: price, [b]: price }], one per book, all on the same bet
 * @param {string} a       first side's key (e.g. 'home', 'over')
 * @param {string} b       second side's key
 * @param {object} [opts]
 * @param {boolean} [opts.power] remove the margin by the power method (moneylines)
 * @returns {null | { books, consensus:{}, fair:{}, best:{} }}
 */
export function priceTwoWay(quotes, a, b, { power = false } = {}) {
  const both = (quotes || []).filter((q) => isNum(q?.[a]) && isNum(q?.[b]));
  if (both.length === 0) return null;
  const ca = medianAmerican(both.map((q) => q[a]));
  const cb = medianAmerican(both.map((q) => q[b]));
  const fair = power ? devigPower(ca, cb) : devig(ca, cb);
  if (!fair) return null;
  const bestOf = (side) => both.reduce((best, q) => (!best || payout(q[side]) > payout(best.price) ? { price: q[side], book: q.book || null } : best), null);
  return {
    books: both.length,
    consensus: { [a]: ca, [b]: cb },
    fair: { [a]: r4(fair.a), [b]: r4(fair.b) },
    best: { [a]: bestOf(a), [b]: bestOf(b) },
  };
}

/**
 * The edge on one side of a priced market.
 * @returns {null | { fair, consensusPrice, bestPrice, book, books, ev }}
 */
export function sideEdge(priced, side) {
  const fair = priced?.fair?.[side];
  const best = priced?.best?.[side];
  if (!isNum(fair) || !best || !isNum(best.price)) return null;
  const pay = payout(best.price);
  return {
    fair,
    consensusPrice: priced.consensus?.[side] ?? null,
    bestPrice: best.price,
    book: best.book || null,
    books: priced.books,
    ev: r4(fair * pay - (1 - fair)),
  };
}

/** Why a candidate is not recommended, or null when it clears every check. */
export function holdReason(pick, gate = MLB_PRICE_GATE) {
  const e = pick?.priceEdge;
  if (!e) return 'no_price';
  if ((e.books ?? 0) < gate.minBooks) return 'few_books';
  if (pick.signalAgainst) return 'signal_against';
  if (e.bestPrice < gate.minPrice || e.bestPrice > gate.maxPrice) return 'price_range';
  if (e.ev > gate.maxEv) return 'price_outlier';
  if (e.ev < gate.minEv) return 'no_price_edge';
  return null;
}

/**
 * Choose the day's recommended picks from the model's sides.
 *
 * @param {Array} candidates picks carrying `priceEdge` (see sideEdge) and `signalAgainst`
 * @returns {{ tier1:Array, tier2:Array, published:Array, held:Map<string,string> }}
 */
export function selectRecommended(candidates = [], gate = MLB_PRICE_GATE) {
  const held = new Map();
  const passing = [];
  for (const p of candidates) {
    const why = holdReason(p, gate);
    if (why) held.set(p.id, why); else passing.push(p);
  }
  passing.sort((x, y) => y.priceEdge.ev - x.priceEdge.ev || (y.betScore?.total ?? 0) - (x.betScore?.total ?? 0));
  const out = { tier1: [], tier2: [], published: [], held };
  const perGame = new Map();
  for (const p of passing) {
    const n = perGame.get(p.gameId) || 0;
    if (n >= gate.maxPerGame) { held.set(p.id, 'one_per_game'); continue; }
    if (out.published.length >= gate.maxPerDay) { held.set(p.id, 'daily_cap'); continue; }
    const tier = p.priceEdge.ev >= gate.topEv ? 'tier1' : 'tier2';
    out[tier].push(p);
    out.published.push(p);
    perGame.set(p.gameId, n + 1);
  }
  return out;
}

export const HOLD_NOTES = Object.freeze({
  no_price: 'No book prices were available for this bet. Tracked, not recommended.',
  few_books: 'Too few books post this bet to trust the middle price. Tracked, not recommended.',
  signal_against: 'The model\'s strongest input points to the other side. Tracked, not recommended.',
  price_range: 'Price is outside the range the model promotes. Tracked, not recommended.',
  price_outlier: 'One book is far off the rest, which is more often a stale price than value. Tracked, not recommended.',
  no_price_edge: 'No book is offering a price that beats the market\'s fair price by enough. Tracked, not recommended.',
  one_per_game: 'Another pick on this game has the better price. Tracked, not recommended.',
  daily_cap: 'The day\'s recommended picks are full; this one had a smaller edge. Tracked, not recommended.',
});
