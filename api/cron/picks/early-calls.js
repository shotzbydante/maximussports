/**
 * GET /api/cron/picks/early-calls
 *
 * Grades the early calls (src/features/picks/lineHistory.js): for each one
 * whose game is over, the result against the number it was made at, the
 * closing number, and how far the line moved toward it. Runs each morning
 * before the calibration job, which reports the scoreboard under
 * `tests.early` at /api/picks/signals.
 */

import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { gradeEarlyCalls } from '../../_lib/lineHistory.js';
import { fetchYesterdayFinals as nbaFinals } from '../../nba/live/_normalize.js';
import { fetchYesterdayFinals as nflFinals } from '../../nfl/live/_normalize.js';
import { fetchScoreboard as ncaamScoreboard } from '../../ncaam/live/_normalize.js';
import { etDateCompact } from '../../_lib/dateWindows.js';

const FINALS = {
  nfl: (ymd) => nflFinals({ slateDate: ymd }),
  nba: (ymd) => nbaFinals({ slateDate: ymd }),
  ncaam: (ymd) => ncaamScoreboard({ dateStr: etDateCompact(ymd) }),
};

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  try {
    const out = await gradeEarlyCalls({
      finalsFor: (sport, ymd) => (FINALS[sport] ? FINALS[sport](ymd) : []),
    });
    console.log(`[cron/picks/early-calls] ${JSON.stringify(out)}`);
    return res.status(200).json(out);
  } catch (e) {
    console.error('[cron/picks/early-calls] failed:', e?.message);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown' });
  }
}
