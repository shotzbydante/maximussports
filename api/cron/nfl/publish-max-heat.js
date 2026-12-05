/**
 * GET /api/cron/nfl/publish-max-heat
 *
 * Publishes the week's MAX HEAT 5 card from the locked board, so /max-heat
 * fills every week without anyone pressing a button.
 *
 * The card reads locked picks. Thursday's game locks Wednesday 9 AM PT and
 * every other game locks Friday 9 AM PT (v2/lockSchedule.js), so the first
 * call that can fill five picks is just after the Friday lock. Vercel calls
 * this a few times on Friday and Saturday; publishMaxHeat does nothing once
 * the week has a card, and does nothing while fewer than five picks are
 * locked, so the extra calls are safe.
 */

import { publishMaxHeat } from '../../_lib/maxHeat.js';
import { requireAdminOrCron } from '../../_lib/requireAuth.js';

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return undefined;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const result = await publishMaxHeat();
    console.log(`[cron/nfl/publish-max-heat] ${JSON.stringify(result)}`);
    return res.status(result.ok ? 200 : 500).json(result);
  } catch (err) {
    console.error('[cron/nfl/publish-max-heat] failed:', err?.message);
    return res.status(500).json({ ok: false, published: false, reason: 'error' });
  }
}
