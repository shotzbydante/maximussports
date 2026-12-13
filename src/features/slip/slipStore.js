/**
 * slipStore — the bet slip, one list across every sport.
 *
 * The slip lives in localStorage so it works signed out, survives moving
 * between sports and never waits on the network. Signed-in people get it
 * mirrored to `slip_items` (see useSlipSync). An item keeps a snapshot of the
 * pick as it was when added, so the slip does not change when the board moves.
 */

import { track } from '../../analytics/index.js';
import { refId } from './pickRef.js';

const KEY = 'mx_bet_slip_v1';
export const SLIP_MAX = 25;

const listeners = new Set();
let cache = null;

const valid = (it) => it && typeof it.sport === 'string' && typeof it.pick_key === 'string';

function read() {
  if (cache) return cache;
  cache = [];
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(KEY) : null;
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) cache = parsed.filter(valid);
  } catch { /* corrupt or blocked storage: start empty */ }
  return cache;
}

function write(next) {
  cache = next;
  try { window.localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  for (const fn of listeners) fn();
}

if (typeof window !== 'undefined') {
  // Another tab changed the slip.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    cache = null;
    for (const fn of listeners) fn();
  });
}

export function getSlip() { return read(); }

export function subscribeSlip(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function inSlip(sport, pickKey) {
  return read().some((it) => it.sport === sport && it.pick_key === pickKey);
}

/**
 * @param {object} snapshot  from slipSnapshot()
 * @returns {{ ok: boolean, reason?: 'invalid'|'duplicate'|'full', item?: object }}
 */
export function addToSlip(snapshot, { surface, silent = false } = {}) {
  if (!valid(snapshot)) return { ok: false, reason: 'invalid' };
  const items = read();
  if (inSlip(snapshot.sport, snapshot.pick_key)) return { ok: false, reason: 'duplicate' };
  if (items.length >= SLIP_MAX) return { ok: false, reason: 'full' };
  const item = { ...snapshot, added_at: snapshot.added_at ?? new Date().toISOString() };
  write([...items, item]);
  if (!silent) {
    track('slip_item_added', {
      sport: item.sport,
      surface,
      pick_key: item.pick_key,
      game_id: item.game_id,
      market: item.market_type,
      selection: item.label,
      tier: item.tier,
      recommended: item.recommended,
      slip_size: items.length + 1,
      slip_sports: new Set([...items, item].map((it) => it.sport)).size,
    });
  }
  return { ok: true, item };
}

export function removeFromSlip(sport, pickKey, { surface, silent = false } = {}) {
  const items = read();
  const next = items.filter((it) => !(it.sport === sport && it.pick_key === pickKey));
  if (next.length === items.length) return false;
  write(next);
  if (!silent) track('slip_item_removed', { sport, surface, pick_key: pickKey, slip_size: next.length });
  return true;
}

export function clearSlip({ silent = false } = {}) {
  const size = read().length;
  if (size === 0) return;
  write([]);
  if (!silent) track('slip_cleared', { slip_size: size });
}

/**
 * Union of the local slip and the server's, local order first.
 * @returns {{ merged: object[], toServer: object[] }} toServer = local-only items
 */
export function mergeSlips(local, server) {
  const have = new Set(local.map(refId));
  const onServer = new Set(server.map(refId));
  const merged = [...local, ...server.filter((it) => !have.has(refId(it)))].slice(0, SLIP_MAX);
  return { merged, toServer: local.filter((it) => !onServer.has(refId(it))) };
}

/** Replace the whole slip (used by the sync after a merge). */
export function setSlip(items) { write(items.filter(valid).slice(0, SLIP_MAX)); }

/** Test helper. */
export function _resetSlip() { cache = null; listeners.clear(); }
