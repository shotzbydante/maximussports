/**
 * GET /api/cron/odds/early-backfill
 *
 * Advances the historical odds purchase by one batch (api/_lib/oddsBackfill.js)
 * and reports where it is. The hourly NBA build calls the same job; this is
 * for an admin who wants to move it along by hand.
 */
import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { runBackfill } from '../../_lib/oddsBackfill.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  const out = await runBackfill({ max: 60, budgetMs: 45_000 });
  console.log(`[cron/odds/early-backfill] ${JSON.stringify(out)}`);
  return res.status(200).json(out);
}
