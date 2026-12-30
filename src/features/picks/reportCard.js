/**
 * The model report card: how each sport's engine has done, in public. Pure.
 *
 * For each sport: the recommended picks' record, units and how often the
 * number we took beat the closing line, over the whole season (since
 * SIGNALS_SINCE) and the last 30 days; leans are counted on their own line
 * and never mixed in. Then the signal scoreboard: each signal's record,
 * units and recent form, and whether it is benched (on probation).
 *
 * Signal names shown here are public names. The internal labels in
 * signals.js describe how a pick is made, which the site does not say.
 */
import { SIGNALS, SIGNALS_SINCE, BREAK_EVEN, onePerPick } from './signals.js';

export const SPORTS = ['nfl', 'nba', 'ncaam'];
export const SPORT_NAME = { nfl: 'NFL', nba: 'NBA', ncaam: 'College basketball' };

/** What each signal is called in public. Says what it is, never how it is found. */
export const PUBLIC_SIGNAL_NAMES = Object.freeze({
  nba_total_tier1: 'NBA Top Play totals',
  nba_total_tier2: 'NBA recommended totals',
  nba_signal_agree: 'NBA spreads',
  nba_rest_spot: 'NBA schedule spots',
  ncaam_spread: 'College spreads',
  ncaam_total: 'College totals',
  nfl_wind_under: 'NFL weather unders',
  nfl_spread_gap: 'NFL spreads',
  nfl_total_gap: 'NFL totals',
});

const HERO = new Set(['tier1', 'tier2', 'tier3']);
const DAY = 86_400_000;
const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

function unitsOf(row) {
  if (typeof row.units === 'number' && Number.isFinite(row.units)) return row.units;
  return row.status === 'won' ? 0.91 : row.status === 'lost' ? -1 : 0;
}

/** Record, units, return per pick and closing-line numbers for a set of graded picks. */
export function summarize(rows = []) {
  const won = rows.filter((r) => r.status === 'won').length;
  const lost = rows.filter((r) => r.status === 'lost').length;
  const push = rows.filter((r) => r.status === 'push').length;
  const n = won + lost + push;
  const units = rows.reduce((s, r) => s + unitsOf(r), 0);
  const clv = rows.map((r) => r.clv_points).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const moved = clv.filter((v) => v !== 0);
  return {
    record: { won, lost, push },
    picks: n,
    winRate: won + lost ? r3(won / (won + lost)) : null,
    units: r1(units),
    roi: n ? r3(units / n) : null,
    close: clv.length ? {
      picks: clv.length,
      avgPoints: Math.round((clv.reduce((s, v) => s + v, 0) / clv.length) * 100) / 100,
      // Of the picks where the line moved, how often it moved our way.
      beat: moved.filter((v) => v > 0).length,
      moved: moved.length,
    } : null,
  };
}

/**
 * @param {Array} rows   graded picks (loadGradedPicks): sport, tier, status, units, clv_points,
 *                       slate_date, game_id, market_type, selection_side, locked_at, created_at
 * @param {object} [opts] { now, signals: the stored signal scorecard's `signals` map, or null }
 */
export function buildReportCard(rows = [], { now = new Date(), signals = null, since = SIGNALS_SINCE } = {}) {
  const picks = onePerPick(rows).filter((r) => String(r.slate_date || '') >= since);
  const cut30 = new Date(now.getTime() - 30 * DAY).toISOString().slice(0, 10);
  const sports = {};
  for (const sport of SPORTS) {
    const mine = picks.filter((r) => r.sport === sport);
    const rec = mine.filter((r) => HERO.has(r.tier));
    const leans = mine.filter((r) => !HERO.has(r.tier));
    sports[sport] = {
      sport,
      name: SPORT_NAME[sport],
      season: summarize(rec),
      last30: summarize(rec.filter((r) => String(r.slate_date) >= cut30)),
      leans: summarize(leans),
    };
  }
  const board = Object.keys(SIGNALS).map((key) => {
    const s = signals?.[key];
    // A hold (signals.js `held`) is never a pick, so it has no line on the public card.
    if (!s || SIGNALS[key].held) return null;
    return {
      key,
      sport: s.sport,
      name: PUBLIC_SIGNAL_NAMES[key] || key,
      record: s.record,
      winRate: s.winRate,
      units: s.units,
      last: s.last,
      window: s.window,
      benched: s.probation === true,
      latest: s.latest,
    };
  }).filter((s) => s && (s.record.won + s.record.lost + s.record.push) > 0);
  return { generatedAt: now.toISOString(), since, breakEven: BREAK_EVEN, sports, signals: board };
}

/** "295-240" or "5-11-1" */
export const recordText = (r = {}) => `${r.won || 0}-${r.lost || 0}${r.push ? `-${r.push}` : ''}`;
/** "+32.0u", "−6.4u" */
export function unitsText(u) {
  if (u == null) return '—';
  return `${u > 0 ? '+' : u < 0 ? '−' : ''}${Math.abs(u).toFixed(1)}u`;
}
