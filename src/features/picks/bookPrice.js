/**
 * A pick, priced at one sportsbook, and the best number for it anywhere.
 *
 * Pure. `books` is the slim per-book shape the boards ship with each game
 * (NFL: game.market.books, NCAAM: board.byGame[].books):
 *   { key, title, lastUpdate,
 *     spread: { homeLine, homePrice, awayPrice },
 *     total:  { line, overPrice, underPrice },
 *     h2h:    { home, away } }
 *
 * A pick is { market: { type: 'runline'|'total'|'moneyline', line }, selection: { side } }.
 * "Best" follows the rule a bettor uses, the same as Ask Maximus
 * (api/_lib/ask/cards.js bestPrices): the most favourable line first, then
 * the best price at that line.
 */

const num = (v) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** The pick's side as this book quotes it: { line, price } or null. */
export function quoteAtBook(pick, book) {
  if (!pick || !book) return null;
  const type = pick.market?.type;
  const side = pick.selection?.side;
  if (type === 'runline' && book.spread) {
    const home = num(book.spread.homeLine);
    if (home == null) return null;
    if (side === 'home') return { line: home, price: num(book.spread.homePrice) };
    if (side === 'away') return { line: -home, price: num(book.spread.awayPrice) };
  }
  if (type === 'total' && book.total) {
    const line = num(book.total.line);
    if (line == null) return null;
    if (side === 'over') return { line, price: num(book.total.overPrice) };
    if (side === 'under') return { line, price: num(book.total.underPrice) };
  }
  if (type === 'moneyline' && book.h2h) {
    const price = num(book.h2h[side]);
    return price == null ? null : { line: null, price };
  }
  return null;
}

/**
 * How good a quote is for the bettor, higher is better: more points on a
 * spread, a lower total for an over, a higher one for an under.
 */
function lineRank(pick, line) {
  if (line == null) return 0;
  return pick.market?.type === 'total' && pick.selection?.side === 'over' ? -line : line;
}

/** True when quote a is better for the bettor than quote b. */
export function isBetter(pick, a, b) {
  if (!a) return false;
  if (!b) return true;
  const ra = lineRank(pick, a.line);
  const rb = lineRank(pick, b.line);
  if (ra !== rb) return ra > rb;
  return (a.price ?? -Infinity) > (b.price ?? -Infinity);
}

/** Does this book row match a saved sportsbook key? Matches the feed's key or its title. */
export function isBook(book, key, titles = []) {
  if (!book || !key) return false;
  if (book.key === key) return true;
  const t = String(book.title || '').toLowerCase();
  return titles.some((x) => t === x.toLowerCase());
}

/**
 * Everything the "your book" line needs.
 * @returns {{ mine: {book,line,price}|null, best: {book,line,price}|null, mineIsBest: boolean, books: number }}
 */
export function priceForReader(pick, books = [], { key = null, titles = [] } = {}) {
  let best = null;
  let mine = null;
  let count = 0;
  for (const b of Array.isArray(books) ? books : []) {
    const q = quoteAtBook(pick, b);
    if (!q || q.price == null) continue;
    count += 1;
    const row = { book: b.title || b.key, line: q.line, price: q.price };
    if (key && isBook(b, key, titles)) mine = row;
    if (isBetter(pick, row, best)) best = row;
  }
  const mineIsBest = !!(mine && best && !isBetter(pick, best, mine));
  return { mine, best, mineIsBest, books: count };
}

/** "+3.5" / "-110": a line or an American price, signed. */
export function signed(v) {
  if (v == null) return '';
  const n = Number(v);
  return `${n > 0 ? '+' : ''}${n}`;
}

/** The pick written at a quote: "+4 (-110)" for a spread, "Over 141.5 (-108)", "-135" for a moneyline. */
export function writeQuote(pick, q) {
  if (!q) return '';
  const price = q.price == null ? '' : signed(q.price);
  if (pick.market?.type === 'moneyline') return price;
  const line = pick.market?.type === 'total'
    ? `${pick.selection?.side === 'over' ? 'Over' : 'Under'} ${q.line}`
    : signed(q.line);
  return `${line}${price ? ` (${price})` : ''}`;
}
