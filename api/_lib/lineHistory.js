/**
 * Line history and early calls: the store. See src/features/picks/lineHistory.js
 * for what these are and why.
 *
 *   recordLines(sport, games)   called by each board build: appends changed
 *                               lines and, for a number seen for the first
 *                               time, the call our projection makes at it
 *   gradeEarlyCalls()           the cron: results and closing numbers
 *   earlySummary()              the calibration job: the scoreboard
 *
 * Production only. Preview deployments share the production database, and
 * a preview must not write the record from unreleased code. Nothing here
 * can fail a board: every error is caught and reported in the result.
 */

import { getJson, setJson } from '../_globalCache.js';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { foldLines, earlyCall, gradeEarlyCall, summarizeEarly, earlyPicks, EARLY_MIN_GAP, earlyRule } from '../../src/features/picks/lineHistory.js';

const KV_LAST = (sport) => `picks:lines:last:v1:${sport}`;
const LAST_TTL_SEC = 12 * 24 * 3600;
const isMissingTable = (e) => e?.code === '42P01' || e?.code === 'PGRST205' || /relation .* does not exist|Could not find the table/i.test(e?.message || '');
let warned = false;

export function canRecord(env = process.env) {
  return env.VERCEL_ENV === 'production' || env.LINE_HISTORY_PERSIST === '1';
}

/**
 * @param {'nfl'|'nba'|'ncaam'} sport
 * @param {Array<object>} games  see foldLines
 */
export async function recordLines(sport, games = [], now = Date.now()) {
  if (!canRecord()) return { ok: true, skipped: 'not_production' };
  try {
    const last = await getJson(KV_LAST(sport)).catch(() => null);
    const { rows, firsts, next } = foldLines(last, games, now);
    if (rows.length === 0) return { ok: true, lines: 0, calls: 0 };
    const db = getSupabaseAdmin();
    const at = new Date(now).toISOString();
    const { error } = await db.from('line_history').insert(rows.map(({ game: g, id, first }) => ({
      sport, game_id: id, start_time: g.startTime, captured_at: at,
      spread_home: g.spreadHome ?? null, total: g.total ?? null,
      ml_home: Number.isFinite(g.homeMl) ? Math.round(g.homeMl) : null, ml_away: Number.isFinite(g.awayMl) ? Math.round(g.awayMl) : null,
      sharp_spread_home: g.sharpSpreadHome ?? null, sharp_total: g.sharpTotal ?? null,
      first_seen: first,
    })));
    if (error) {
      if (isMissingTable(error)) {
        if (!warned) { warned = true; console.error('[lineHistory] line_history is missing. Run docs/line-history-migration.sql in Supabase.'); }
        return { ok: false, reason: 'migration_missing' };
      }
      return { ok: false, reason: error.message };
    }
    const calls = firsts.map((f) => {
      const c = earlyCall(f, now);
      return c && { ...c, sport, game_id: String(f.game.gameId), home: f.game.home || null, away: f.game.away || null, start_time: f.game.startTime, model_version: f.game.modelVersion || null };
    }).filter(Boolean);
    let saved = 0;
    if (calls.length) {
      const r = await db.from('early_calls').upsert(calls, { onConflict: 'sport,game_id,market', ignoreDuplicates: true });
      if (!r.error) saved = calls.length; else console.warn(`[lineHistory] early calls: ${r.error.message}`);
    }
    // Only once the rows are in: a failed insert is retried on the next build.
    await setJson(KV_LAST(sport), next, { exSeconds: LAST_TTL_SEC });
    return { ok: true, lines: rows.length, calls: saved };
  } catch (e) {
    console.warn(`[lineHistory] ${sport} skipped: ${e?.message}`);
    return { ok: false, reason: e?.message || 'exception' };
  }
}

/**
 * Grade early calls whose games are over.
 * @param {object} a
 * @param {(sport:string, ymd:string)=>Promise<Array>} a.finalsFor  normalized finals for an Eastern date
 */
export async function gradeEarlyCalls({ finalsFor, now = Date.now(), limit = 900 } = {}) {
  const db = getSupabaseAdmin();
  const cutoff = new Date(now - 4 * 3600e3).toISOString();
  const { data: pending, error } = await db.from('early_calls').select('*').eq('status', 'pending').lt('start_time', cutoff).order('start_time').limit(limit);
  if (error) return { ok: false, reason: isMissingTable(error) ? 'migration_missing' : error.message };
  if (!pending?.length) return { ok: true, graded: 0, pending: 0 };
  const etDay = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  const finals = new Map();
  for (const key of new Set(pending.map((c) => `${c.sport}|${etDay(c.start_time)}`))) {
    const [sport, ymd] = key.split('|');
    try {
      for (const g of await finalsFor(sport, ymd)) {
        const h = Number(g?.teams?.home?.score), a = Number(g?.teams?.away?.score);
        if ((g?.gameState?.isFinal || g?.status === 'final') && Number.isFinite(h) && Number.isFinite(a)) finals.set(`${sport}|${g.gameId}`, { home: h, away: a });
      }
    } catch (e) { console.warn(`[lineHistory] finals ${key}: ${e?.message}`); }
  }
  let graded = 0;
  const gradeOne = async (c) => {
    const final = finals.get(`${c.sport}|${c.game_id}`);
    // A game with no final a week on was postponed or dropped: close it out so it is not asked for again.
    if (!final) {
      if (now - Date.parse(c.start_time) > 7 * 864e5) await db.from('early_calls').update({ status: 'void', graded_at: new Date(now).toISOString() }).eq('id', c.id);
      return;
    }
    const col = c.market === 'total' ? 'total' : 'spread_home';
    const { data: closeRows } = await db.from('line_history').select(`${col}, captured_at`).eq('sport', c.sport).eq('game_id', c.game_id)
      .lte('captured_at', c.start_time).not(col, 'is', null).order('captured_at', { ascending: false }).limit(1);
    const closeLine = closeRows?.[0]?.[col] == null ? null : Number(closeRows[0][col]);
    const g = gradeEarlyCall({ market: c.market, side: c.side, open_line: Number(c.open_line) }, final, closeLine);
    const { error: upErr } = await db.from('early_calls').update({
      status: g.status, clv: g.clv, close_status: g.close_status, close_line: closeLine,
      final_home: final.home, final_away: final.away, graded_at: new Date(now).toISOString(),
    }).eq('id', c.id);
    if (!upErr) graded += 1;
  };
  // A college Saturday is 300 calls at two queries each, so a few at a time.
  for (let i = 0; i < pending.length; i += 12) await Promise.all(pending.slice(i, i + 12).map(gradeOne));
  return { ok: true, graded, pending: pending.length - graded };
}

/** The early-call scoreboard for the calibration job, or null. Never throws. */
export async function earlySummary({ since = '2026-12-30' } = {}) {
  try {
    const db = getSupabaseAdmin();
    const rows = [];
    // The API returns a thousand rows at most; college alone passes that in a week.
    for (let page = 0; page < 30; page += 1) {
      const { data, error } = await db.from('early_calls').select('id, sport, market, gap, status, close_status, clv').in('status', ['won', 'lost', 'push']).gte('created_at', since)
        .order('id', { ascending: true }).range(page * 1000, page * 1000 + 999);
      if (error) return null;
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    return summarizeEarly(rows);
  } catch { return null; }
}

/**
 * The early picks to show on a board (src/features/picks/lineHistory.js
 * earlyPicks). Reads only, so previews show them too. Never throws.
 * @param {'nfl'|'nba'} sport
 * @param {Array<object>} games  { gameId, startTime, spreadHome, total, home, away }
 */
export async function earlyPicksFor(sport, games = [], now = Date.now()) {
  try {
    const ids = [...new Set(games.map((g) => String(g.gameId)))];
    if (!ids.length) return [];
    const db = getSupabaseAdmin();
    const { data, error } = await db.from('early_calls').select('game_id, market, side, open_line, proj, gap, start_time, created_at')
      .eq('sport', sport).eq('status', 'pending').gte('gap', EARLY_MIN_GAP).in('game_id', ids).limit(500);
    if (error) return [];
    const rule = earlyRule(sport);
    return earlyPicks(data || [], games, now, rule.markets, rule.gaps);
  } catch { return []; }
}
