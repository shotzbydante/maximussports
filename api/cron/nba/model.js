/**
 * GET /api/cron/nba/model
 *
 * Rebuilds the NBA model's data (api/_lib/nbaModel.js): ratings fitted to
 * the last 14 months of results, and for each team who sat out its last
 * game, its best player, and how hot its opponents have shot from three.
 * Runs twice each morning because the box score files it reads are posted
 * overnight and are sometimes late.
 */

import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { refreshNbaModel } from '../../_lib/nbaModel.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  try {
    const m = await refreshNbaModel();
    console.log(`[cron/nba/model] ok=${m.ok} through=${m.dataThrough} games=${m.ratings?.games ?? 0}`);
    return res.status(200).json({ ok: m.ok, asOf: m.asOf, dataThrough: m.dataThrough, games: m.ratings?.games ?? 0, teams: Object.keys(m.ratings?.teams || {}).length });
  } catch (e) {
    console.error('[cron/nba/model] failed:', e?.message);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown' });
  }
}
