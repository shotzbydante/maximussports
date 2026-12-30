import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useOptionalAuth } from '../../context/AuthContext';
import { getSupabase } from '../../lib/supabaseClient';
import { track } from '../../analytics/index.js';
import { slipSnapshot } from './pickRef.js';
import { addToSlip, removeFromSlip, clearSlip, getSlip, subscribeSlip, mergeSlips, setSlip } from './slipStore.js';

export const toSlipRow = (item, userId) => ({
  user_id: userId,
  sport: item.sport,
  pick_key: item.pick_key,
  game_id: item.game_id ?? null,
  slate_date: item.slate_date ?? null,
  snapshot: item,
  added_at: item.added_at,
  // Saving a pick (again) puts it back on the slip.
  cleared_at: null,
});

/**
 * Take a signed-in person's saved picks off their slip on the server. The rows
 * stay, marked cleared, because My record grades every pick they saved.
 */
export function clearServerSlip(userId, keys = null) {
  const sb = getSupabase();
  if (!sb || !userId || (keys && keys.length === 0)) return Promise.resolve();
  const mark = () => sb.from('slip_items').update({ cleared_at: new Date().toISOString() })
    .eq('user_id', userId).is('cleared_at', null);
  if (!keys) return mark().then(() => {}, () => {});
  // One update per sport keeps the filter simple.
  const bySport = new Map();
  for (const k of keys) bySport.set(k.sport, [...(bySport.get(k.sport) || []), k.pick_key]);
  return Promise.all([...bySport].map(([sport, pickKeys]) => mark().eq('sport', sport).in('pick_key', pickKeys)))
    .then(() => {}, () => {});
}

export const fromSlipRow = (row) => ({
  ...(row.snapshot || {}),
  sport: row.sport,
  pick_key: row.pick_key,
  game_id: row.game_id,
  slate_date: row.slate_date,
  added_at: row.added_at,
});

/**
 * The slip for any page, any sport. Adds and removes are instant and local;
 * a signed-in person's changes are mirrored to the server in the background.
 */
export function useSlip() {
  const items = useSyncExternalStore(subscribeSlip, getSlip, getSlip);
  const { user } = useOptionalAuth();
  const userId = user?.id ?? null;

  const add = useCallback((pick, sport, { surface, lean = false, now = null } = {}) => {
    const res = addToSlip(slipSnapshot(pick, sport, { lean, now }), { surface });
    if (res.ok && userId) {
      getSupabase()?.from('slip_items')
        .upsert(toSlipRow(res.item, userId), { onConflict: 'user_id,sport,pick_key' })
        .then(() => {}, () => {});
    }
    return res;
  }, [userId]);

  const remove = useCallback((sport, pickKey, { surface } = {}) => {
    const removed = removeFromSlip(sport, pickKey, { surface });
    if (removed && userId) {
      getSupabase()?.from('slip_items').delete()
        .eq('user_id', userId).eq('sport', sport).eq('pick_key', pickKey)
        .then(() => {}, () => {});
    }
    return removed;
  }, [userId]);

  const clear = useCallback(({ surface } = {}) => {
    const size = getSlip().length;
    clearSlip({ silent: true });
    // Without this the next page load would bring every pick back from the account.
    if (userId) clearServerSlip(userId);
    if (size) track('slip_cleared', { surface, slip_size: size });
  }, [userId]);

  const has = useCallback(
    (sport, pickKey) => items.some((it) => it.sport === sport && it.pick_key === pickKey),
    [items],
  );

  return { items, add, remove, clear, has, count: items.length };
}

/**
 * Mount once, app-wide. On sign-in, merges the device's slip with the
 * account's so a slip started signed out is kept.
 */
export function useSlipSync() {
  const { user } = useOptionalAuth();
  const userId = user?.id ?? null;

  useEffect(() => {
    const sb = getSupabase();
    if (!sb || !userId) return undefined;
    let cancelled = false;
    (async () => {
      try {
        // Only picks still on the slip; cleared ones stay on the server for My record.
        const { data, error } = await sb.from('slip_items').select('*')
          .eq('user_id', userId).is('cleared_at', null).order('added_at');
        if (error || cancelled) return;
        const local = getSlip();
        const { merged, toServer, settled } = mergeSlips(local, (data || []).map(fromSlipRow));
        if (merged.length !== local.length) setSlip(merged);
        if (settled.length) await clearServerSlip(userId, settled);
        if (toServer.length) {
          await sb.from('slip_items').upsert(toServer.map((it) => toSlipRow(it, userId)), { onConflict: 'user_id,sport,pick_key' });
        }
        if (toServer.length || merged.length !== local.length) {
          track('slip_synced', { local_count: local.length, server_count: (data || []).length, merged_count: merged.length });
        }
      } catch { /* the slip keeps working from this device */ }
    })();
    return () => { cancelled = true; };
  }, [userId]);
}
