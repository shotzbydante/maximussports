/**
 * GET /api/cron/social/stats  (Vercel Cron, once a day)
 *
 * Saves the day's Instagram and X follower counts and how recent posts did
 * (api/_lib/social/stats.js). Reads only; posts nothing.
 */
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { collectSocialStats } from '../../_lib/social/stats.js';

export const config = { maxDuration: 120 };

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return undefined;
  res.setHeader('Cache-Control', 'no-store');
  const started = Date.now();
  try {
    const report = await collectSocialStats({
      db: getSupabaseAdmin(),
      log: (event, data) => console.log(`[cron/social/stats] ${event} ${JSON.stringify(data)}`),
    });
    return res.status(200).json({ ok: true, ...report, ms: Date.now() - started });
  } catch (err) {
    console.error('[cron/social/stats] failed:', err?.message);
    return res.status(500).json({ ok: false, error: err?.message });
  }
}
