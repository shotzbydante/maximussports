/**
 * GET /api/cron/ncaam/settle-yesterday
 *
 * Grades every NCAAM pick whose tip-off date is yesterday (Eastern) against
 * that day's finals and writes pick_results. Also re-checks today, so a
 * manual run in the evening grades the afternoon games.
 *
 *   ?date=YYYY-MM-DD  one slate
 *   ?force=1          re-grade picks that already have a result
 */

import { settleNcaamSlate } from '../../_lib/ncaamSettle.js';
import { yesterdayET } from '../../_lib/dateWindows.js';
import { requireAdminOrCron } from '../../_lib/requireAuth.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  const slateDate = req?.query?.date || yesterdayET();
  const force = req?.query?.force === '1';
  try {
    return res.status(200).json(await settleNcaamSlate({ slateDate, force, tag: 'cron/ncaam/settle-yesterday' }));
  } catch (e) {
    console.error('[cron/ncaam/settle-yesterday] fatal:', e);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown', slateDate });
  }
}
