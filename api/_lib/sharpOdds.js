/**
 * The sharpest book's line for a game (Dec 30, 2026 audit, item 9).
 *
 * Our "market" is the median of the US books in the feed. The books that
 * take the largest bets move first, so their number is the better guess at
 * where the line will close. This reads that number so every NFL and NBA
 * call can be saved with it (picks/measure.js sharpExtra) and the
 * calibration job can say whether calls the sharp book disagrees with do
 * worse. It changes no pick.
 *
 * A sharp book already in the US feed (Circa) is read for free. Pinnacle is
 * not in the US region: set ODDS_SHARP_BOOKS=pinnacle to ask for it in a
 * second, small request (spreads and totals for one book: two credits a
 * refresh on The Odds API, beside the three the main request costs).
 */

import { SHARP_BOOKS, sharpLines } from '../../src/features/picks/measure.js';

const TIMEOUT_MS = 5000;

/** Books to ask for separately, from the environment. Empty by default. */
export function extraSharpBooks(env = process.env) {
  return String(env.ODDS_SHARP_BOOKS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

/**
 * Attach the extra sharp books to raw Odds API events as `sharpBookmakers`.
 * Returns the events untouched when nothing is configured or the request fails.
 */
export async function attachSharp(oddsBase, apiKey, events, env = process.env) {
  const books = extraSharpBooks(env);
  if (!books.length || !apiKey || !Array.isArray(events) || events.length === 0) return events;
  try {
    const params = new URLSearchParams({ apiKey, bookmakers: books.join(','), markets: 'spreads,totals', oddsFormat: 'american', dateFormat: 'iso' });
    const r = await fetch(`${oddsBase}?${params}`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) { console.warn(`[sharpOdds] ${r.status}`); return events; }
    const data = await r.json();
    const byId = new Map((Array.isArray(data) ? data : []).map((e) => [e.id, e.bookmakers || []]));
    return events.map((e) => (byId.has(e.id) ? { ...e, sharpBookmakers: byId.get(e.id) } : e));
  } catch (err) {
    console.warn(`[sharpOdds] skipped: ${err?.message}`);
    return events;
  }
}

/**
 * The sharp line for one raw event.
 * @param {object} ev                  Odds API event (bookmakers, optional sharpBookmakers)
 * @param {(name:string)=>boolean} isHome  does this outcome name belong to the home team
 * @returns {{ spreadHome:number|null, total:number|null, book:string }|null}
 */
export function sharpOfEvent(ev, isHome) {
  const rows = [];
  for (const bm of [...(ev?.sharpBookmakers || []), ...(ev?.bookmakers || [])]) {
    if (!SHARP_BOOKS.includes(bm?.key)) continue;
    const row = { key: bm.key };
    for (const mkt of bm.markets || []) {
      if (mkt.key === 'spreads') {
        const h = (mkt.outcomes || []).find((o) => isHome(o.name));
        if (typeof h?.point === 'number') row.spreadHome = h.point;
      } else if (mkt.key === 'totals') {
        const o = (mkt.outcomes || []).find((x) => x.name === 'Over');
        if (typeof o?.point === 'number') row.total = o.point;
      }
    }
    rows.push(row);
  }
  return sharpLines(rows);
}
