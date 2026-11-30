/**
 * GET /api/ncaam/picks/built
 *
 * The NCAAM picks board: recommended picks (a book's price beats the
 * market), a lean on each featured game and market, picks already in play,
 * and the numbers behind each game. Same contract as /api/nfl/picks/built.
 *
 *   ?debug=1  bypasses the caches and adds the engine's hold counts
 */

import { createCache, coalesce } from '../../_cache.js';
import { buildNcaamPicksBoard } from '../../_lib/ncaamPicksBuilder.js';
import { NCAAM_MODEL_VERSION } from '../../../src/features/ncaam/picks/buildNcaamPicks.js';

const cache = createCache(60_000);
const KEY = `ncaam:picks:built:${NCAAM_MODEL_VERSION}`;

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const debug = req.query?.debug === '1';
  res.setHeader('Cache-Control', debug ? 'no-store' : 'public, s-maxage=60, stale-while-revalidate=120');

  if (!debug) {
    const hit = cache.get(KEY);
    if (hit) return res.status(200).json({ ...hit, _cached: true });
  }
  try {
    const { board, source, persisted } = await coalesce(KEY, () => buildNcaamPicksBoard());
    const payload = { ...board, _source: source };
    if (source === 'fresh' && !debug) cache.set(KEY, payload);
    return res.status(200).json(debug ? { ...payload, _persisted: persisted || null } : payload);
  } catch (err) {
    console.error('[ncaam/picks/built] fatal:', err?.message);
    return res.status(200).json({
      sport: 'ncaam', tiers: { tier1: [], tier2: [], tier3: [] }, fullSlatePicks: [], heroPicks: [], trackingPicks: [],
      startedPicks: [], byGame: [], meta: { picksPublished: 0 }, generatedAt: new Date().toISOString(), _error: err?.message, _source: 'error',
    });
  }
}
