/**
 * Opening numbers: the first spread and total we saw for each game, kept in
 * KV so every call can be saved with how far the market has moved since
 * (src/features/picks/measure.js). Measurement only; nothing here chooses a
 * pick, and a KV failure leaves the calls without a `move`, nothing else.
 */

import { getJson, setJson } from '../_globalCache.js';
import { foldOpens } from '../../src/features/picks/measure.js';

const KEY = (sport) => `picks:open:v1:${sport}`;
const TTL_SEC = 8 * 24 * 3600;

/** { [gameId]: { spreadHome, total, startTime, at } }, or null. Never throws. */
export async function getOpeningLines(sport) {
  try { return (await getJson(KEY(sport))) || null; } catch { return null; }
}

/**
 * Remember the first number seen for any game or market that has none yet.
 * @param {string} sport
 * @param {Array<{ gameId, startTime, spreadHome, total }>} games
 * @param {object|null} stored  what getOpeningLines returned for this build, to save a read
 */
export async function saveOpeningLines(sport, games = [], stored = undefined, now = Date.now()) {
  try {
    const before = stored === undefined ? await getJson(KEY(sport)).catch(() => null) : stored;
    const { map, added } = foldOpens(before, games, now);
    if (added === 0) return { ok: true, added: 0 };
    await setJson(KEY(sport), map, { exSeconds: TTL_SEC });
    return { ok: true, added };
  } catch (e) {
    console.warn(`[openingLines] ${sport} skipped: ${e?.message}`);
    return { ok: false, added: 0 };
  }
}
