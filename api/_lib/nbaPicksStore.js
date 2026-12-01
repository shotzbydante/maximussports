/**
 * NBA pick measurement: closing-line snapshots, pick locking, and
 * closing-line value. None of it chooses a pick.
 *
 *   - Snapshots: the consensus line and prices for each game still to tip
 *     off, kept in KV. The last one taken before tip-off is the closing
 *     line. Every board build refreshes them, and the close-lines cron
 *     takes one more in the last half hour before each tip.
 *   - Locks: the first time a pick is recommended, its row is marked
 *     `locked_at`. That row (side, line and price as published) is the one
 *     graded, whatever the engine says about the game later in the day.
 *   - Closing value: written onto graded rows by the settle cron.
 */

import { getJson, setJson } from '../_globalCache.js';
import { getSupabaseAdmin } from './supabaseAdmin.js';
import { etDayFromISO } from './dateWindows.js';
import { closingValue, closingValueDue } from '../../src/features/nba/picks/v2/closingValue.js';

const KV_CLOSE = 'nba:line:close';
const CLOSE_TTL_SEC = 6 * 24 * 60 * 60;
const KEEP_MS = 4 * 24 * 60 * 60 * 1000;
/** A snapshot older than this at tip-off is not a closing line. */
export const CLOSE_WINDOW_MS = 60 * 60 * 1000;

function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }

/** The line and prices worth keeping for one game, or null when it has none. */
export function snapshotOf(game, now = Date.now()) {
  const m = game?.market || {};
  const spreadHome = isNum(m.pregameSpread) ? m.pregameSpread : null;
  const total = isNum(m.pregameTotal) ? m.pregameTotal : null;
  const mlHome = isNum(m.moneyline?.home) ? m.moneyline.home : null;
  const mlAway = isNum(m.moneyline?.away) ? m.moneyline.away : null;
  if (spreadHome == null && total == null && mlHome == null) return null;
  return {
    gameId: String(game.gameId),
    startTime: game.startTime || null,
    capturedAt: new Date(now).toISOString(),
    spreadHome, total, mlHome, mlAway,
    spreadPrices: m.spreadPrices || null,
    totalPrices: m.totalPrices || null,
    books: isNum(m.booksCount) ? m.booksCount : null,
  };
}

/**
 * Fold fresh snapshots into the stored map. A game that has tipped off is
 * never overwritten, so its last pre-tip snapshot stands as the close.
 * Pure; exported for tests.
 */
export function foldSnapshots(stored, games, now = Date.now()) {
  const next = {};
  for (const [id, s] of Object.entries(stored || {})) {
    const tip = Date.parse(s?.startTime || '');
    if (Number.isFinite(tip) && now - tip > KEEP_MS) continue;       // long over
    next[id] = s;
  }
  let saved = 0;
  for (const g of games || []) {
    const tip = Date.parse(g?.startTime || '');
    if (!Number.isFinite(tip) || tip <= now) continue;               // only before tip-off
    const snap = snapshotOf(g, now);
    if (!snap) continue;
    next[snap.gameId] = snap;
    saved += 1;
  }
  return { map: next, saved };
}

/** Save the current line for every game still to tip off. Never throws. */
export async function saveLineSnapshots(games = [], now = Date.now()) {
  try {
    const stored = await getJson(KV_CLOSE).catch(() => null);
    const { map, saved } = foldSnapshots(stored, games, now);
    if (saved === 0) return { ok: true, saved: 0 };
    await setJson(KV_CLOSE, map, { exSeconds: CLOSE_TTL_SEC });
    return { ok: true, saved };
  } catch (e) {
    console.warn(`[nbaPicksStore] line snapshots skipped: ${e?.message}`);
    return { ok: false, saved: 0 };
  }
}

/**
 * Closing snapshots by game id. One taken after tip-off, or more than an
 * hour before it, is ignored: no closing value is better than a wrong one.
 */
export async function getClosingSnapshots() {
  const out = new Map();
  try {
    const stored = await getJson(KV_CLOSE);
    for (const [id, s] of Object.entries(stored || {})) {
      const tip = Date.parse(s?.startTime || ''), at = Date.parse(s?.capturedAt || '');
      if (!Number.isFinite(tip) || !Number.isFinite(at)) continue;
      if (at > tip || tip - at > CLOSE_WINDOW_MS) continue;
      out.set(String(id), s);
    }
  } catch { /* best effort */ }
  return out;
}

/**
 * Which of a board's recommended picks should be locked now: recommended,
 * playing on the board's own date (a row for tomorrow's game is stored
 * under today's slate and never graded), and not on a market that already
 * has a lock. Pure; exported for tests.
 */
export function picksToLock(board, lockedKeys = new Set()) {
  const out = [];
  const seen = new Set(lockedKeys);
  for (const p of board?.fullSlatePicks || []) {
    if (p?.pickRole !== 'hero' || !p.id) continue;
    if (etDayFromISO(p.matchup?.startTime) !== board?.date) continue;
    const key = `${p.gameId}|${p.market?.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/**
 * Lock the recommended picks of the run just written. Best effort: a
 * failure leaves the picks unlocked, and they are graded as before.
 */
export async function lockRecommended({ board, runId, now = new Date() }) {
  if (!runId || !board?.date) return { ok: false, locked: 0, reason: 'no_run' };
  const heroes = (board.fullSlatePicks || []).filter((p) => p?.pickRole === 'hero');
  if (heroes.length === 0) return { ok: true, locked: 0 };
  let sb;
  try { sb = getSupabaseAdmin(); } catch { return { ok: false, locked: 0, reason: 'no_supabase' }; }
  try {
    const gameIds = [...new Set(heroes.map((p) => String(p.gameId)))];
    const { data, error } = await sb.from('picks')
      .select('game_id, market_type')
      .eq('sport', 'nba').eq('slate_date', board.date)
      .in('game_id', gameIds).not('locked_at', 'is', null);
    if (error) return { ok: false, locked: 0, reason: error.message };
    const lockedKeys = new Set((data || []).map((r) => `${r.game_id}|${r.market_type}`));
    const todo = picksToLock(board, lockedKeys);
    if (todo.length === 0) return { ok: true, locked: 0 };
    const { data: done, error: upErr } = await sb.from('picks')
      .update({ locked_at: now.toISOString() })
      .eq('run_id', runId).eq('sport', 'nba')
      .in('pick_key', todo.map((p) => p.id))
      .select('id');
    if (upErr) return { ok: false, locked: 0, reason: upErr.message };
    return { ok: true, locked: (done || []).length };
  } catch (e) {
    return { ok: false, locked: 0, reason: e?.message || 'exception' };
  }
}

/**
 * Work out and store closing-line value for a slate's picks of record.
 * @param {Array} picks rows from getPicksForSlate
 */
export async function saveClosingValues(picks = [], now = Date.now()) {
  const due = picks.filter((p) => closingValueDue(p, now));
  if (due.length === 0) return { ok: true, saved: 0, due: 0 };
  const snaps = await getClosingSnapshots();
  let sb;
  try { sb = getSupabaseAdmin(); } catch { return { ok: false, saved: 0, due: due.length }; }
  let saved = 0;
  for (const p of due) {
    const close = snaps.get(String(p.game_id));
    if (!close) continue;
    const v = closingValue(p, close);
    if (v.clvEv == null && v.clvPoints == null) continue;
    const { error } = await sb.from('picks')
      .update({ closing_line: v.closingLine, clv_points: v.clvPoints, clv_ev: v.clvEv })
      .eq('id', p.id);
    if (!error) saved += 1;
  }
  return { ok: true, saved, due: due.length };
}
