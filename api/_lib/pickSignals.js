/**
 * Signal scorecard: read the graded picks, grade each signal
 * (src/features/picks/signals.js), keep the result in KV where the picks
 * builders read it.
 *
 *   runCalibration()  the cron: Supabase → scorecard → KV
 *   getSignals()      the builders: KV → { key: { record, last, probation } }
 *
 * A builder that finds no scorecard (KV down, or the job has never run)
 * gets null and falls back to the constants in each sport's outcome.js, so
 * nothing here can stop a board from building.
 */

import { createCache } from '../_cache.js';
import { getJson, setJson } from '../_globalCache.js';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { buildSignalScorecard, SIGNALS_SINCE } from '../../src/features/picks/signals.js';
import { earlySummary } from './lineHistory.js';

export const KV_SIGNALS = 'picks:signals:v1';
/** The job runs daily; a scorecard this old is from a job that stopped, and is ignored. */
const MAX_AGE_MS = 8 * 24 * 3600 * 1000;
const KV_TTL_SEC = 30 * 24 * 3600;
const PAGE = 1000;
const MAX_PAGES = 20;

const memo = createCache(10 * 60 * 1000);

const COLUMNS = 'id, sport, slate_date, game_id, tier, market_type, selection_side, model_version, bet_score_components, start_time, locked_at, created_at, clv_points, driver:payload->outcome->>driver, pick_results!inner(status, units)';
/** Extra columns for the admin picks-engine page: the line, price, book and teams. */
const DETAIL_COLUMNS = `${COLUMNS.replace(', pick_results!inner(status, units)', '')}, line_value, price_american, book, closing_line, model_prob, away_team_slug, home_team_slug, pick_results!inner(status, units)`;

function flatten(p) {
  const r = Array.isArray(p.pick_results) ? p.pick_results[0] : p.pick_results;
  return {
    ...p,
    pick_results: undefined,
    status: r?.status ?? 'pending',
    units: r?.units == null ? null : Number(r.units),
    clv_points: p.clv_points == null ? null : Number(p.clv_points),
    ...('line_value' in p ? {
      line_value: p.line_value == null ? null : Number(p.line_value),
      closing_line: p.closing_line == null ? null : Number(p.closing_line),
      model_prob: p.model_prob == null ? null : Number(p.model_prob),
    } : {}),
  };
}

/** Every graded NFL, NBA and college pick since the cut-off. */
export async function loadGradedPicks(db, { since = SIGNALS_SINCE, detail = false } = {}) {
  const rows = [];
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await db
      .from('picks')
      .select(detail ? DETAIL_COLUMNS : COLUMNS)
      .in('sport', ['nfl', 'nba', 'ncaam'])
      .gte('slate_date', since)
      .in('pick_results.status', ['won', 'lost', 'push'])
      .order('id', { ascending: true })
      .range(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw new Error(`graded picks query failed: ${error.message}`);
    rows.push(...(data || []).map(flatten));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

/**
 * Grade every signal and store the scorecard.
 * @param {{ dry?: boolean, now?: Date }} [opts]  dry: work it out, store nothing
 */
export async function runCalibration({ dry = false, now = new Date() } = {}) {
  const db = getSupabaseAdmin();
  const rows = await loadGradedPicks(db);
  const card = buildSignalScorecard(rows, { now });
  // The early-call shadow test (api/_lib/lineHistory.js): our side at the first number we saw, by sport, market and gap.
  const early = await earlySummary();
  if (early && Object.keys(early).length) card.tests.early = early;
  const before = await getJson(KV_SIGNALS).catch(() => null);
  // What changed since the last run: the reason to read the cron's log.
  const changes = [];
  for (const [key, s] of Object.entries(card.signals)) {
    const was = before?.signals?.[key]?.probation === true;
    if (was !== s.probation) changes.push({ signal: key, probation: s.probation, last: s.last });
  }
  if (!dry) {
    await setJson(KV_SIGNALS, card, { exSeconds: KV_TTL_SEC });
    memo.set(KV_SIGNALS, card);
  }
  return { ok: true, dry, picks: rows.length, changes, scorecard: card };
}

/** The stored scorecard, or null when there is none or it is too old to trust. */
export async function getSignalScorecard({ now = Date.now() } = {}) {
  const cached = memo.get(KV_SIGNALS);
  if (cached) return cached;
  const card = await getJson(KV_SIGNALS).catch(() => null);
  if (!card?.signals || !card.generatedAt) return null;
  if (now - Date.parse(card.generatedAt) > MAX_AGE_MS) return null;
  memo.set(KV_SIGNALS, card);
  return card;
}

/** Just the signals map for a builder, or null. Never throws. */
export async function getSignals() {
  try { return (await getSignalScorecard())?.signals || null; } catch { return null; }
}
