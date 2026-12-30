/**
 * GET /api/cron/ncaam/box
 *
 * Rebuilds the college box score notes (api/_lib/ncaamBox.js): each team's
 * shooting luck and who sat out its last game. Runs three times each morning
 * because the files it reads are posted overnight and are sometimes late.
 */

import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { refreshNcaamBox } from '../../_lib/ncaamBox.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return;
  try {
    const b = await refreshNcaamBox();
    const out = { ok: b.ok, asOf: b.asOf, dataThrough: b.dataThrough, games: b.games, teams: Object.keys(b.notes).length };
    console.log(`[cron/ncaam/box] ${JSON.stringify(out)}`);
    return res.status(200).json(out);
  } catch (e) {
    console.error('[cron/ncaam/box] failed:', e?.message);
    return res.status(200).json({ ok: false, error: e?.message || 'unknown' });
  }
}
