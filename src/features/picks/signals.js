/**
 * Signals: the handful of reasons the engines recommend a pick, each graded
 * on its own. Pure.
 *
 * A "signal" is one rule that turns a game into a recommended pick: an NBA
 * Top Play total, a college spread a point and a half better than the
 * market, an NFL under in the wind. The calibration job
 * (api/cron/picks/calibrate.js) grades each one every morning from the
 * settled picks and writes the result where the builders read it:
 *
 *   - the season record, which the NBA engine turns into a win chance
 *     (it used to be pasted into outcome.js by hand);
 *   - the record over the signal's last N decided picks. When that window is
 *     full and under break-even, the signal goes on probation: its picks
 *     are still written and graded, as leans, and come back as picks when
 *     the window is back above the bar.
 *
 * New rows carry the signal's key in bet_score_components.signal. Older
 * rows are recognised by sport, market, tier and model version.
 */

/** A -110 bet has to win this often to break even. */
export const BREAK_EVEN = 0.524;
/** Graded picks before this date belong to engines that no longer run. */
export const SIGNALS_SINCE = '2026-11-22';

export const SIGNALS = Object.freeze({
  nba_total_tier1: { sport: 'nba', label: 'NBA Top Play totals', window: 50 },
  // 30, not 50: tier 2 is the signal closest to the line, so it is watched on a shorter leash.
  nba_total_tier2: { sport: 'nba', label: 'NBA recommended totals', window: 30 },
  nba_rest_spot: { sport: 'nba', label: 'NBA rested road team', window: 50 },
  // 100, not 50: college posts dozens of picks a night, so 50 is one slate and one cold night
  // (Dec 15 2026 totals went 8-16) would sideline a signal that is winning over weeks.
  ncaam_spread: { sport: 'ncaam', label: 'College spreads, 1.5+ points better than the market', window: 100 },
  ncaam_total: { sport: 'ncaam', label: 'College totals, 1+ point better than the market', window: 100 },
  nfl_wind_under: { sport: 'nfl', label: 'NFL unders in 10+ mph wind', window: 50 },
  nfl_spread_gap: { sport: 'nfl', label: 'NFL spreads 5+ points off our projection', window: 50 },
  nfl_total_gap: { sport: 'nfl', label: 'NFL totals 4+ points off our projection', window: 50 },
});

const HERO = new Set(['tier1', 'tier2', 'tier3']);
const DECIDED = new Set(['won', 'lost']);

/**
 * Which signal a stored pick belongs to, or null.
 * @param {object} row  picks columns: sport, tier, market_type, model_version, slate_date,
 *                      bet_score_components, and `driver` (payload.outcome.driver) where a sport saves one
 */
export function signalOf(row) {
  if (!row) return null;
  const tag = row.bet_score_components?.signal;
  if (tag && SIGNALS[tag]) return tag;
  if (!HERO.has(row.tier)) return null;
  const v = String(row.model_version || '');
  if (row.sport === 'nba') {
    if (row.market_type === 'total' && (row.tier === 'tier1' || row.tier === 'tier2')) return `nba_total_${row.tier}`;
    if (row.market_type === 'runline' && v.startsWith('nba-picks-v3')) return 'nba_rest_spot';
    return null;
  }
  if (row.sport === 'ncaam') {
    // Totals were already taken at a point better in v2.0.0. Spreads were taken at one point then, a different rule.
    if (row.market_type === 'total' && v.startsWith('ncaam-picks-v2')) return 'ncaam_total';
    return null;
  }
  if (row.sport === 'nfl' && v.startsWith('nfl-picks-v3')) {
    if (row.driver === 'wind') return 'nfl_wind_under';
    if (row.market_type === 'runline') return 'nfl_spread_gap';
    if (row.market_type === 'total') return 'nfl_total_gap';
  }
  return null;
}

/** Units for one graded pick: the stored figure, or a -110 ticket when an older row has none. */
function unitsOf(row) {
  if (typeof row.units === 'number' && Number.isFinite(row.units)) return row.units;
  return row.status === 'won' ? 0.91 : row.status === 'lost' ? -1 : 0;
}

const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;
const rate = (won, lost) => (won + lost > 0 ? r3(won / (won + lost)) : null);

/**
 * One pick per game, market and side: a locked row ahead of an unlocked one, then the newest.
 * (Results sit on one row per pick already; this keeps a re-run from counting twice.)
 */
export function onePerPick(rows = []) {
  const best = new Map();
  const stamp = (r) => `${r.locked_at ? '1' : '0'}|${r.locked_at || ''}|${r.created_at || ''}`;
  for (const r of rows) {
    const key = `${r.sport}|${r.game_id}|${r.market_type}|${r.selection_side}`;
    const cur = best.get(key);
    if (!cur || stamp(r) > stamp(cur)) best.set(key, r);
  }
  return [...best.values()];
}

/**
 * Grade every signal.
 * @param {Array<object>} rows  graded picks: the columns signalOf reads, plus status, units, clv_points,
 *                              start_time, game_id, selection_side, locked_at, created_at
 * @returns {{ generatedAt:string, since:string, breakEven:number, signals:Record<string, object> }}
 */
export function buildSignalScorecard(rows = [], { now = new Date(), since = SIGNALS_SINCE } = {}) {
  const bySignal = new Map(Object.keys(SIGNALS).map((k) => [k, []]));
  for (const row of onePerPick(rows)) {
    if (since && String(row.slate_date || '') < since) continue;
    const key = signalOf(row);
    if (key) bySignal.get(key).push(row);
  }
  const signals = {};
  for (const [key, def] of Object.entries(SIGNALS)) {
    const list = bySignal.get(key).sort((a, b) => String(b.start_time || b.slate_date).localeCompare(String(a.start_time || a.slate_date)));
    const count = (xs, status) => xs.filter((r) => r.status === status).length;
    const decided = list.filter((r) => DECIDED.has(r.status));
    const recent = decided.slice(0, def.window);
    const clv = list.map((r) => r.clv_points).filter((v) => typeof v === 'number' && Number.isFinite(v));
    const won = count(list, 'won'), lost = count(list, 'lost');
    const last = { n: recent.length, won: count(recent, 'won'), lost: count(recent, 'lost') };
    last.winRate = rate(last.won, last.lost);
    // Probation needs a full window: a new signal is not judged on a handful of games.
    const probation = last.n >= def.window && last.winRate < BREAK_EVEN;
    signals[key] = {
      key, sport: def.sport, label: def.label, window: def.window,
      record: { won, lost, push: count(list, 'push') },
      winRate: rate(won, lost),
      units: r2(list.reduce((s, r) => s + unitsOf(r), 0)),
      clv: clv.length ? { points: r2(clv.reduce((s, v) => s + v, 0) / clv.length), picks: clv.length } : null,
      last,
      probation,
      // How many of the graded picks were made while on probation (stored as leans).
      shadow: list.filter((r) => !HERO.has(r.tier)).length,
      latest: list[0]?.slate_date || null,
    };
  }
  return { generatedAt: now.toISOString(), since, breakEven: BREAK_EVEN, signals };
}

/** "17-6 (73.9%)" */
export function signalRecordText(s) {
  if (!s?.record) return '';
  const { won, lost } = s.record;
  return `${won}-${lost}${won + lost ? ` (${((100 * won) / (won + lost)).toFixed(1)}%)` : ''}`;
}
