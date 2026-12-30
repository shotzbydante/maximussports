/**
 * The historical odds purchase, run from production (Dec 30, 2026).
 *
 * Pulls one early number for every NFL and NBA game since 2022 from The Odds
 * API's historical snapshots (src/features/picks/earlyLines.js) and keeps
 * them in early_lines_history, so the replays can say whether the edge
 * against opening lines is still there after 2021.
 *
 * It runs in small batches behind the hourly NBA build and stops by itself:
 *
 *   done          every planned snapshot is in
 *   refused       the API would not serve history (the plan does not include
 *                 it, or the key is wrong); tried again once a day
 *   cost_higher   a snapshot cost more credits than expected
 *   low_quota     the key is down to the floor kept for the live boards
 *   over_budget   the job has spent what it was allowed to
 *
 * Env: ODDS_API_KEY; ODDS_BACKFILL=off turns it off; ODDS_BACKFILL_FLOOR
 * (credits always left for the live boards, default 3000);
 * ODDS_BACKFILL_BUDGET (most this job may spend, default 14000).
 * Production only. The key is never logged or stored.
 */
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { ODDS_SPORT_KEY, snapshotMoments, snapshotGames } from '../../src/features/picks/earlyLines.js';

export const BACKFILL_PLAN = Object.freeze([
  { sport: 'nfl', from: 2022, to: 2026, every: 1 },
  { sport: 'nba', from: 2022, to: 2026, every: 2 },
]);
export const EXPECTED_COST = 20;   // 10 credits a market a region: spreads and totals, US books
const BASE = 'https://api.the-odds-api.com/v4/historical/sports';
const RETRY_REFUSED_MS = 24 * 3600e3;
const num = (v, d) => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : d);

/** What to do next given a sport's saved state. Pure. */
export function nextStep(state, total, { now = Date.now(), floor = 3000, budget = 14000, spentAll = 0 } = {}) {
  const idx = state?.idx ?? 0;
  if (idx >= total) return { go: false, status: 'done' };
  if (['refused', 'cost_higher', 'error'].includes(state?.status) && now - Date.parse(state.updated_at || 0) < RETRY_REFUSED_MS) return { go: false, status: state.status };
  if (state?.remaining != null && state.remaining - EXPECTED_COST < floor && state?.status === 'low_quota' && now - Date.parse(state.updated_at || 0) < RETRY_REFUSED_MS) return { go: false, status: 'low_quota' };
  if (spentAll + EXPECTED_COST > budget) return { go: false, status: 'over_budget' };
  return { go: true, status: 'running' };
}

/**
 * Advance the job by up to `max` snapshots or `budgetMs`, whichever comes first.
 * Never throws.
 */
export async function runBackfill({ max = 25, budgetMs = 25_000, env = process.env, fetcher = fetch, now = Date.now() } = {}) {
  if (env.VERCEL_ENV !== 'production' && env.ODDS_BACKFILL !== 'force') return { ok: true, skipped: 'not_production' };
  if (env.ODDS_BACKFILL === 'off') return { ok: true, skipped: 'off' };
  const apiKey = env.ODDS_API_KEY;
  if (!apiKey) return { ok: false, reason: 'no_key' };
  const floor = num(env.ODDS_BACKFILL_FLOOR, 3000);
  const budget = num(env.ODDS_BACKFILL_BUDGET, 14000);
  const started = Date.now();
  try {
    const db = getSupabaseAdmin();
    const { data: states, error } = await db.from('odds_backfill_state').select('*');
    if (error) return { ok: false, reason: /does not exist|Could not find the table/i.test(error.message) ? 'migration_missing' : error.message };
    const bySport = new Map((states || []).map((s) => [s.sport, s]));
    let spentAll = (states || []).reduce((a, s) => a + (s.spent || 0), 0);
    const out = { ok: true, fetched: 0, games: 0, sports: {} };
    for (const plan of BACKFILL_PLAN) {
      const list = snapshotMoments({ ...plan, now });
      const state = bySport.get(plan.sport) || { sport: plan.sport, idx: 0, spent: 0, remaining: null, status: 'running' };
      let step = nextStep(state, list.length, { now, floor, budget, spentAll });
      let { idx, spent, remaining } = state;
      let note = null;
      while (step.go && out.fetched < max && Date.now() - started < budgetMs) {
        const at = list[idx];
        const url = `${BASE}/${ODDS_SPORT_KEY[plan.sport]}/odds?regions=us&markets=spreads,totals&oddsFormat=american&dateFormat=iso&date=${at.toISOString().replace(/\.\d+Z$/, 'Z')}&apiKey=${apiKey}`;
        const r = await fetcher(url, { signal: AbortSignal.timeout(15_000) });
        if (!r.ok) {
          const body = (await r.text().catch(() => '')).slice(0, 200);
          // 401, 403 and 422 are the API saying no; anything else is worth another try next hour.
          step = { go: false, status: [401, 403, 422].includes(r.status) ? 'refused' : 'error' };
          note = `HTTP ${r.status} ${body}`;
          break;
        }
        const cost = num(r.headers.get('x-requests-last'), null);
        const left = num(r.headers.get('x-requests-remaining'), null);
        const games = snapshotGames(plan.sport, await r.json(), at);
        if (games.length) {
          const up = await db.from('early_lines_history').upsert(games.map((g) => ({
            sport: g.sport, event_id: g.eventId, snapshot: g.snapshot, commence: g.commence, date_et: g.dateEt, home: g.home, away: g.away,
            spread_home: g.spreadHome, total: g.total, books: g.books, sharp_spread_home: g.sharpSpreadHome, sharp_total: g.sharpTotal,
          })), { onConflict: 'sport,event_id', ignoreDuplicates: true });
          if (up.error) { step = { go: false, status: 'error' }; note = up.error.message; break; }
        }
        idx += 1; out.fetched += 1; out.games += games.length;
        if (cost != null) { spent += cost; spentAll += cost; }
        if (left != null) remaining = left;
        if (cost != null && cost > EXPECTED_COST) { step = { go: false, status: 'cost_higher' }; note = `A snapshot cost ${cost} credits, not ${EXPECTED_COST}.`; break; }
        if (left != null && left - EXPECTED_COST < floor) { step = { go: false, status: 'low_quota' }; note = `${left} credits left; ${floor} are kept for the live boards.`; break; }
        step = nextStep({ ...state, idx, status: 'running' }, list.length, { now, floor, budget, spentAll });
        await new Promise((res) => setTimeout(res, 200));
      }
      const status = idx >= list.length ? 'done' : step.status;
      const changed = idx !== state.idx || status !== state.status || !bySport.has(plan.sport);
      if (changed) {
        await db.from('odds_backfill_state').upsert({ sport: plan.sport, idx, total: list.length, spent, remaining, status, note, updated_at: new Date().toISOString() }, { onConflict: 'sport' });
      }
      out.sports[plan.sport] = { idx, total: list.length, spent, remaining, status, ...(note ? { note } : {}) };
      // One sport at a time: the NBA starts when the NFL is in.
      if (status !== 'done') break;
    }
    return out;
  } catch (e) {
    return { ok: false, reason: e?.message || 'exception' };
  }
}

/** Every stored early line for a sport, oldest first. */
export async function loadEarlyLines(sport) {
  const db = getSupabaseAdmin();
  const rows = [];
  for (let page = 0; page < 20; page += 1) {
    const { data, error } = await db.from('early_lines_history').select('*').eq('sport', sport).order('commence').order('event_id').range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    rows.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return rows;
}
