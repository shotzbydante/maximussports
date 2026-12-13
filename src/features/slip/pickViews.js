/**
 * pickViews — record that a person actually looked at a pick.
 *
 * `picks_board_view` only says a board loaded. The called-it alerts need to
 * know which picks a person saw, so each ticket reports itself once it has
 * been at least half on screen for a second.
 *
 * Everyone gets a `pick_viewed` analytics event. Signed-in people also get a
 * row in `pick_views` (first view only), written in small batches. Every
 * failure is swallowed: recording a view must never affect the page.
 */

import { track } from '../../analytics/index.js';
import { getSupabase } from '../../lib/supabaseClient.js';
import { refId } from './pickRef.js';

const SEEN_KEY = 'mx_pick_views_v1';
const FLUSH_MS = 2000;

let seen = null;
let queue = [];
let timer = null;

function loadSeen() {
  if (seen) return seen;
  seen = new Set();
  try {
    const raw = window.sessionStorage.getItem(SEEN_KEY);
    for (const id of raw ? JSON.parse(raw) : []) seen.add(id);
  } catch { /* private mode: in-memory only */ }
  return seen;
}

function saveSeen() {
  try { window.sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-400))); } catch { /* ignore */ }
}

export function toRow(ref, userId, surface) {
  return {
    user_id: userId,
    sport: ref.sport,
    pick_key: ref.pick_key,
    game_id: ref.game_id,
    slate_date: ref.slate_date,
    market_type: ref.market_type,
    selection_label: ref.label,
    tier: ref.tier,
    recommended: ref.recommended,
    surface: surface ?? null,
  };
}

async function flush(client = getSupabase()) {
  timer = null;
  const rows = queue;
  queue = [];
  if (!client || rows.length === 0) return;
  try {
    await client.from('pick_views').upsert(rows, { onConflict: 'user_id,sport,pick_key', ignoreDuplicates: true });
  } catch { /* best effort */ }
}

/**
 * @returns {boolean} true when this was the first view this session
 */
export function recordPickView(ref, { surface, rank, userId = null } = {}) {
  if (!ref || typeof window === 'undefined') return false;
  const id = `${userId || 'guest'}|${refId(ref)}`;
  const s = loadSeen();
  if (s.has(id)) return false;
  s.add(id);
  saveSeen();

  track('pick_viewed', {
    sport: ref.sport,
    surface,
    rank,
    pick_key: ref.pick_key,
    game_id: ref.game_id,
    market: ref.market_type,
    selection: ref.label,
    tier: ref.tier,
    recommended: ref.recommended,
    slate_date: ref.slate_date,
  });

  if (userId) {
    queue.push(toRow(ref, userId, surface));
    if (!timer) timer = setTimeout(flush, FLUSH_MS);
  }
  return true;
}

/** Test helpers. */
export function _reset() { seen = null; queue = []; if (timer) clearTimeout(timer); timer = null; }
export function _queued() { return queue; }
export { flush as _flush };
