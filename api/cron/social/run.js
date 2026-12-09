/**
 * GET /api/cron/social/run  (Vercel Cron, every 10 minutes)
 *
 * The social engine's tick (api/_lib/social/job.js): publishes a scheduled
 * post whose time has come (Instagram, then X when on) and lines up the daily
 * "Called It" recaps. Sends nothing that the owner has not scheduled.
 */
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { requireAdminOrCron } from '../../_lib/requireAuth.js';
import { runSocialJob } from '../../_lib/social/job.js';

export const config = { maxDuration: 300 };

export default async function handler(req, res) {
  if (!(await requireAdminOrCron(req, res))) return undefined;
  res.setHeader('Cache-Control', 'no-store');
  const started = Date.now();
  try {
    const report = await runSocialJob({
      db: getSupabaseAdmin(),
      deadline: started + 280_000,
      log: (event, data) => console.log(`[cron/social/run] ${event} ${JSON.stringify(data)}`),
    });
    return res.status(200).json({ ok: true, ...report, ms: Date.now() - started });
  } catch (err) {
    console.error('[cron/social/run] failed:', err?.message);
    return res.status(500).json({ ok: false, error: err?.message });
  }
}
