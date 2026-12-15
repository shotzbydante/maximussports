/**
 * GET /api/picks/signals
 *
 * The signal scorecard the calibration job stored (api/_lib/pickSignals.js):
 * each signal's season record, units, closing-line value, its last-N record
 * and whether it is on probation. Public and read-only.
 */
import { getSignalScorecard } from '../_lib/pickSignals.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=3600');
  const card = await getSignalScorecard().catch(() => null);
  return res.status(200).json(card || { generatedAt: null, signals: {} });
}
