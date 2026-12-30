/**
 * GET /api/picks/recent?sport=nba|nfl|ncaam
 *
 * The last seven days for a sport's home page (api/_lib/recentRecord.js):
 * the recommended picks' record, the leans' record and the leans that hit.
 * Public, cached at the edge for 15 minutes.
 */
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { loadRecent } from '../_lib/recentRecord.js';
import { SPORTS } from '../_lib/social/calledIt.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const sport = String(req.query?.sport || '').toLowerCase();
  if (!SPORTS[sport]) return res.status(400).json({ error: 'sport must be nba, nfl or ncaam' });
  try {
    const out = await loadRecent(getSupabaseAdmin(), sport);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json(out);
  } catch (err) {
    console.error('[picks/recent]', err?.message || err);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
    return res.status(200).json({ sport, error: 'unavailable' });
  }
}
