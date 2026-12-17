/**
 * Picks engine analytics for the admin page (/dashboard/engine). Pure.
 *
 * The API sends every graded NFL, NBA and college pick since the engines'
 * cut-off, one row per game, market and side. Everything here slices those
 * rows: filter by sport, recommended or lean, window and market, then group
 * by any dimension (tier, side, engine version, signal, book, week, closing
 * line, price, model win chance) and summarize each group.
 *
 * Admin only: signal labels here are the internal ones that say how a pick is made.
 */
import { SIGNALS, signalOf } from './signals.js';
import { summarize } from './reportCard.js';

export { summarize };

const unitsOf = (r) => (typeof r.units === 'number' && Number.isFinite(r.units) ? r.units : r.status === 'won' ? 0.91 : r.status === 'lost' ? -1 : 0);
const HERO = new Set(['tier1', 'tier2', 'tier3']);
const DAY = 86_400_000;

export const isRecommended = (r) => HERO.has(r.tier);

export const MARKET_NAME = { runline: 'Spread', spread: 'Spread', total: 'Total', moneyline: 'Moneyline' };
const marketOf = (r) => MARKET_NAME[r.market_type] || r.market_type || 'Other';

/** Over, Under, Favorite, Underdog or Pick'em. */
export function sideOf(r) {
  const side = String(r.selection_side || '').toLowerCase();
  if (side === 'over') return 'Over';
  if (side === 'under') return 'Under';
  if (r.market_type === 'moneyline') {
    if (r.price_american == null) return 'Unknown';
    return r.price_american < 0 ? 'Favorite' : 'Underdog';
  }
  if (r.line_value == null) return 'Unknown';
  if (r.line_value === 0) return "Pick'em";
  return r.line_value < 0 ? 'Favorite' : 'Underdog';
}

/** Monday of the slate's week, "2026-12-14". */
export function weekOf(slate) {
  const d = new Date(`${String(slate).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * DAY).toISOString().slice(0, 10);
}

export function closeOf(r) {
  const v = r.clv_points;
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'No closing line';
  return v > 0 ? 'Beat the close' : v < 0 ? 'Worse than the close' : 'Same as the close';
}

export function priceOf(r) {
  const p = r.price_american;
  if (p == null) return 'Unknown';
  if (p > 0 || p >= -104) return '-104 or better';
  if (p >= -115) return '-105 to -115';
  if (p >= -130) return '-116 to -130';
  return 'Shorter than -130';
}

export function chanceOf(r) {
  const p = r.model_prob;
  if (typeof p !== 'number' || !Number.isFinite(p) || p <= 0) return 'Unknown';
  if (p < 0.53) return 'Under 53%';
  if (p < 0.55) return '53 to 55%';
  if (p < 0.58) return '55 to 58%';
  return '58% and up';
}

const TIER_NAME = { tier1: 'Tier 1', tier2: 'Tier 2', tier3: 'Tier 3' };

/** The ways to slice the picks, in the order the page offers them. */
export const DIMENSIONS = [
  { key: 'market', label: 'Market', of: marketOf },
  { key: 'tier', label: 'Tier', of: (r) => TIER_NAME[r.tier] || 'Lean' },
  { key: 'side', label: 'Side', of: sideOf },
  { key: 'signal', label: 'Signal', of: (r) => SIGNALS[signalOf(r)]?.label || 'No signal' },
  { key: 'version', label: 'Engine version', of: (r) => r.model_version || 'Unknown' },
  { key: 'book', label: 'Book', of: (r) => r.book || 'Unknown' },
  { key: 'week', label: 'Week', of: (r) => weekOf(r.slate_date), sort: 'key-desc' },
  { key: 'close', label: 'Closing line', of: closeOf },
  { key: 'price', label: 'Price', of: priceOf },
  { key: 'chance', label: 'Model win chance', of: chanceOf },
];

/**
 * @param {Array} rows
 * @param {{ sport?: string, kind?: 'rec'|'lean'|'all', days?: number|null, market?: string, now?: Date }} f
 */
export function filterRows(rows = [], { sport = 'all', kind = 'rec', days = null, market = 'all', now = new Date() } = {}) {
  const cut = days ? new Date(now.getTime() - days * DAY).toISOString().slice(0, 10) : null;
  return rows.filter((r) => (
    (sport === 'all' || r.sport === sport)
    && (kind === 'all' || (kind === 'rec' ? isRecommended(r) : !isRecommended(r)))
    && (!cut || String(r.slate_date) >= cut)
    && (market === 'all' || marketOf(r) === market)
  ));
}

/** One summary per value of the dimension, biggest groups first (weeks newest first). */
export function breakdown(rows = [], dimKey = 'market') {
  const dim = DIMENSIONS.find((d) => d.key === dimKey) || DIMENSIONS[0];
  const groups = new Map();
  for (const r of rows) {
    const k = dim.of(r);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  const out = [...groups.entries()].map(([key, list]) => ({ key, ...summarize(list) }));
  if (dim.sort === 'key-desc') return out.sort((a, b) => String(b.key).localeCompare(String(a.key)));
  return out.sort((a, b) => b.picks - a.picks || String(a.key).localeCompare(String(b.key)));
}

/** Running units by slate date, oldest first, for the trend line. */
export function unitsTrend(rows = []) {
  const byDay = new Map();
  for (const r of rows) {
    const d = String(r.slate_date).slice(0, 10);
    byDay.set(d, (byDay.get(d) || 0) + unitsOf(r));
  }
  let run = 0;
  return [...byDay.keys()].sort().map((d) => {
    run += byDay.get(d);
    return { date: d, units: Math.round(run * 10) / 10 };
  });
}

/** Newest picks first, for the pick log. */
export function pickLog(rows = [], limit = 100) {
  return [...rows]
    .sort((a, b) => String(b.start_time || b.slate_date).localeCompare(String(a.start_time || a.slate_date)))
    .slice(0, limit);
}
