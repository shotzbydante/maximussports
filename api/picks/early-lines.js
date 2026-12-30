/**
 * GET /api/picks/early-lines?sport=nfl|nba
 *
 * The early lines bought from the historical snapshots, as the CSV the
 * replays read (scripts/nfl/backtest.mjs --early, scripts/nba/replay.mjs
 * --early). Public: these are old market numbers, nothing of ours.
 */
import { loadEarlyLines } from '../_lib/oddsBackfill.js';
import { EARLY_CSV_HEAD, earlyCsvRow } from '../../src/features/picks/earlyLines.js';
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const sport = String(req.query?.sport || '').toLowerCase();
  if (sport === 'status') {
    const { data } = await getSupabaseAdmin().from('odds_backfill_state').select('sport, idx, total, spent, remaining, status, note, updated_at');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ state: data || [] });
  }
  if (sport !== 'nfl' && sport !== 'nba') return res.status(400).json({ error: 'sport must be nfl or nba' });
  try {
    const rows = await loadEarlyLines(sport);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600');
    return res.status(200).send([EARLY_CSV_HEAD, ...rows.map((r) => earlyCsvRow({
      sport: r.sport, snapshot: new Date(r.snapshot).toISOString(), commence: new Date(r.commence).toISOString().replace('.000Z', 'Z'), dateEt: r.date_et, home: r.home, away: r.away,
      spreadHome: r.spread_home, total: r.total, books: r.books, sharpSpreadHome: r.sharp_spread_home, sharpTotal: r.sharp_total,
    }))].join('\n') + '\n');
  } catch (e) {
    return res.status(200).json({ error: 'unavailable', reason: e?.message || null });
  }
}
