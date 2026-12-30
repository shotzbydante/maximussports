/**
 * NCAAM picks storage: locking, the read path for grading and the record,
 * and closing-line snapshots. The NFL rules (nflPicksStore.js), with bulk
 * writes because a college Saturday has ten times the games.
 *
 * One pick per game per market counts toward the record:
 *   1. the first locked recommended pick, if there is one
 *   2. otherwise the locked lean
 *
 * A pick is locked once, when it is first published, with its line, price
 * and book. That row is never rewritten; it is the ticket that is graded.
 * Already-locked markets are read before each write, and resolvePicks()
 * takes the earliest lock, so two builds racing each other cannot change
 * the record.
 */

import { getSupabaseAdmin } from './supabaseAdmin.js';
import { buildPickRow } from './picksHistory.js';
import { resolvePicks } from './nflPicksStore.js';
import { etDayFromISO } from './dateWindows.js';

const SPORT = 'ncaam';
const isMissingTable = (e) => e?.code === '42P01' || e?.code === 'PGRST205' || /relation .* does not exist|Could not find the table/i.test(e?.message || '');
let warnedSnapshots = false;

/** Writes happen in production only: preview deployments share the production database. */
export function canPersist() {
  return process.env.VERCEL_ENV === 'production' || process.env.NCAAM_PICKS_PERSIST === '1';
}

const chunk = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
const isHeroRow = (r) => r.tier !== 'tracking';
const lockKey = (gameId, market, hero) => `${gameId}|${market}|${hero ? 'h' : 't'}`;

/** Locked rows for a set of games. `ok: false` when storage is unavailable. */
export async function getLockedPicks(gameIds = []) {
  const ids = [...new Set(gameIds.map(String))];
  if (ids.length === 0) return { rows: [], ok: true };
  let sb;
  try { sb = getSupabaseAdmin(); } catch { return { rows: [], ok: false, reason: 'no_supabase' }; }
  try {
    const rows = [];
    for (const part of chunk(ids, 150)) {
      const { data, error } = await sb.from('picks')
        .select('id, pick_key, game_id, market_type, selection_side, line_value, price_american, tier, book, locked_at, expected_value, bet_score, rationale, payload, slate_date, start_time, away_team_slug, home_team_slug, created_at')
        .eq('sport', SPORT).in('game_id', part).not('locked_at', 'is', null);
      if (error) return { rows: [], ok: false, reason: error.message };
      rows.push(...(data || []));
    }
    return { rows, ok: true };
  } catch (e) {
    return { rows: [], ok: false, reason: e?.message || 'exception' };
  }
}

/**
 * Lock picks that are not locked yet.
 * @param {object} args
 * @param {Array}  args.picks   canonical pick objects from the board
 * @param {'hero'|'tracking'} args.role
 * @param {Array}  args.existing  locked rows already read for these games
 * @returns {Promise<{ ok:boolean, locked:string[], skipped:number, reason?:string }>}
 */
export async function lockPicks({ picks = [], role, board, existing = [], now = new Date() }) {
  const hero = role === 'hero';
  const taken = new Set(existing.map((r) => lockKey(r.game_id, r.market_type, isHeroRow(r))));
  const fresh = picks.filter((p) => p?.id && !taken.has(lockKey(p.gameId, p.market?.type, hero)));
  if (fresh.length === 0) return { ok: true, locked: [], skipped: picks.length };
  let sb;
  try { sb = getSupabaseAdmin(); } catch { return { ok: false, locked: [], skipped: 0, reason: 'no_supabase' }; }

  const bySlate = new Map();
  for (const p of fresh) {
    const date = etDayFromISO(p?.matchup?.startTime);
    if (!date) continue;
    if (!bySlate.has(date)) bySlate.set(date, []);
    bySlate.get(date).push(p);
  }

  const locked = [];
  let skipped = picks.length - fresh.length;
  const lockedAt = now.toISOString();
  for (const [slateDate, list] of bySlate) {
    const { data: run, error: runErr } = await sb.from('picks_runs').insert({
      sport: SPORT,
      slate_date: slateDate,
      generated_at: board?.generatedAt || lockedAt,
      model_version: board?.modelVersion,
      config_version: board?.configVersion,
      meta: { part: `locked-${role}`, picks: list.length },
      payload: { sport: SPORT, date: slateDate, part: `locked-${role}`, pickIds: list.map((p) => p.id) },
    }).select('id').single();
    if (runErr) return { ok: false, locked, skipped, reason: runErr.message };

    const rows = [];
    for (const pick of list) {
      const stored = { ...pick, tier: hero ? pick.tier : 'tracking' };
      const { row, issues } = buildPickRow({
        pick: stored, runId: run.id, sport: SPORT, slateDate,
        modelVersion: board?.modelVersion, configVersion: board?.configVersion,
      });
      if (issues.length > 0) { skipped += 1; console.error(`[ncaamPicksStore] lock skipped ${pick.id}: ${issues.join('; ')}`); continue; }
      rows.push({ ...row, book: pick.book?.title || null, locked_at: lockedAt, expected_value: pick.ev ?? null, payload: hero ? stored : null });
    }
    for (const part of chunk(rows, 100)) {
      const { error } = await sb.from('picks').insert(part);
      if (error) { console.error(`[ncaamPicksStore] lock failed: ${error.code} ${error.message}`); skipped += part.length; continue; }
      locked.push(...part.map((r) => r.pick_key));
    }
  }
  return { ok: true, locked, skipped };
}

/** The record's picks for a range of slate dates, one per game and market. */
export async function getNcaamPicks({ from, to = from }) {
  let sb;
  try { sb = getSupabaseAdmin(); }
  catch (e) { return { picks: [], totalRaw: 0, ok: false, error: e?.message || 'supabase_unavailable' }; }
  try {
    const rows = [];
    for (let page = 0; page < 30; page += 1) {
      const { data, error } = await sb.from('picks')
        .select('*, pick_results(*)')
        .eq('sport', SPORT).gte('slate_date', from).lte('slate_date', to)
        .order('created_at', { ascending: true })
        .range(page * 1000, page * 1000 + 999);
      if (error) return { picks: [], totalRaw: 0, ok: false, error: error.message };
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const picks = resolvePicks(rows);
    return { picks, totalRaw: rows.length, droppedDuplicates: rows.length - picks.length, ok: true };
  } catch (e) {
    return { picks: [], totalRaw: 0, ok: false, error: e?.message || 'exception' };
  }
}

/**
 * Save the consensus for each game still to tip off: { gameId, startTime, market }, on the board or not. The last snapshot
 * before tip-off is the closing line. Needs docs/ncaam-picks-migration.sql;
 * without it nothing is saved and picks are graded without closing-line value.
 */
export async function saveLineSnapshots(games = [], { now = new Date() } = {}) {
  const rows = [];
  for (const g of games) {
    const tip = Date.parse(g?.startTime || '');
    if (!Number.isFinite(tip) || tip <= now.getTime()) continue;
    const m = g.market || {};
    if (m.fairMargin == null && m.fairTotal == null && m.fairHomeWin == null) continue;
    rows.push({
      game_id: String(g.gameId), start_time: g.startTime, captured_at: now.toISOString(),
      spread_home: m.spreadHome ?? null, total: m.total ?? null,
      fair_margin: m.fairMargin ?? null, fair_total: m.fairTotal ?? null, fair_home_win: m.fairHomeWin ?? null,
      books: m.books ?? null,
    });
  }
  if (rows.length === 0) return { ok: true, saved: 0 };
  let sb;
  try { sb = getSupabaseAdmin(); } catch { return { ok: false, saved: 0, reason: 'no_supabase' }; }
  const { error } = await sb.from('ncaam_line_snapshots').upsert(rows, { onConflict: 'game_id' });
  if (error) {
    if (isMissingTable(error)) {
      if (!warnedSnapshots) { warnedSnapshots = true; console.warn('[ncaamPicksStore] ncaam_line_snapshots is missing. Run docs/ncaam-picks-migration.sql for closing-line value.'); }
      return { ok: false, saved: 0, reason: 'migration_missing' };
    }
    return { ok: false, saved: 0, reason: error.message };
  }
  return { ok: true, saved: rows.length };
}

/** Closing snapshots keyed by game id. A snapshot taken after tip-off is ignored. */
export async function getLineSnapshots(gameIds = []) {
  const ids = [...new Set(gameIds.map(String))];
  const out = new Map();
  if (ids.length === 0) return out;
  let sb;
  try { sb = getSupabaseAdmin(); } catch { return out; }
  try {
    for (const part of chunk(ids, 150)) {
      const { data, error } = await sb.from('ncaam_line_snapshots').select('*').in('game_id', part);
      if (error) return out;
      for (const r of data || []) {
        if (r.start_time && r.captured_at && Date.parse(r.captured_at) > Date.parse(r.start_time)) continue;
        out.set(String(r.game_id), r);
      }
    }
  } catch { /* best effort */ }
  return out;
}

/** Write closing-line value onto graded picks. Best effort. */
export async function saveClosingValues(updates = []) {
  if (updates.length === 0) return { ok: true, saved: 0 };
  let sb;
  try { sb = getSupabaseAdmin(); } catch { return { ok: false, saved: 0 }; }
  let saved = 0;
  for (const u of updates) {
    const { error } = await sb.from('picks').update({ closing_line: u.closingLine, clv_points: u.clvPoints, clv_ev: u.clvEv }).eq('id', u.id);
    if (!error) saved += 1;
  }
  return { ok: true, saved };
}
