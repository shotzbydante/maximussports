/**
 * GET /api/picks/report-card
 *
 * The model report card (src/features/picks/reportCard.js): each sport's
 * recommended record, units and closing-line numbers, leans on their own
 * line, and the signal scoreboard, from every graded pick since the
 * engines' cut-off. Public and read-only; signal names are the public ones.
 */
import { createCache } from '../_cache.js';
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { loadGradedPicks } from '../_lib/pickSignals.js';
import { buildSignalScorecard } from '../../src/features/picks/signals.js';
import { buildReportCard } from '../../src/features/picks/reportCard.js';

const memo = createCache(10 * 60 * 1000);
const KEY = 'report-card:v1';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  try {
    let card = memo.get(KEY);
    if (!card) {
      const rows = await loadGradedPicks(getSupabaseAdmin());
      const now = new Date();
      card = buildReportCard(rows, { now, signals: buildSignalScorecard(rows, { now }).signals });
      memo.set(KEY, card);
    }
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=1800, stale-while-revalidate=7200');
    return res.status(200).json(card);
  } catch (err) {
    console.error('[api/picks/report-card] failed:', err?.message || err);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(503).json({ error: 'The report card is unavailable right now.' });
  }
}
