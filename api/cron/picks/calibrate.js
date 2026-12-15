/**
 * GET/POST /api/cron/picks/calibrate
 *
 * Grades every signal the engines recommend on (NBA Top Play totals,
 * college spreads and totals better than the market, NFL wind unders and
 * projection gaps) from the settled picks, and stores the scorecard the
 * picks builders read. Runs every morning after the three settle jobs.
 *
 * A signal whose last 50 picks (30 for NBA tier 2 totals) won less than
 * 52.4% goes on probation: the builders keep writing and grading its picks
 * as leans, and it returns when the window is back above the bar.
 *
 *   ?dry=1  work it out and return it, store nothing
 */

import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { runCalibration } from '../../_lib/pickSignals.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  const dry = req?.query?.dry === '1' || req?.query?.dry === 'true';
  try {
    const out = await runCalibration({ dry });
    if (out.changes.length) console.log(`[calibrate] probation changes: ${JSON.stringify(out.changes)}`);
    return res.status(200).json(out);
  } catch (err) {
    console.error('[calibrate] failed:', err?.message);
    return res.status(200).json({ ok: false, error: err?.message || 'calibration failed' });
  }
}
