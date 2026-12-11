/**
 * GET /api/picks/track-record
 *
 * The "We called it" record for each sport (api/_lib/trackRecord.js): the
 * shortest of 7, 14 or 30 days with a winning market, its best lines and its
 * best hits. Public, and cached at the edge for 15 minutes, since picks are
 * graded overnight.
 */
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { loadTrackRecord } from '../_lib/trackRecord.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const out = await loadTrackRecord(getSupabaseAdmin());
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=900, stale-while-revalidate=3600');
    return res.status(200).json(out);
  } catch (err) {
    console.error('[track-record]', err?.message || err);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
    return res.status(200).json({ sports: [], error: 'unavailable' });
  }
}
