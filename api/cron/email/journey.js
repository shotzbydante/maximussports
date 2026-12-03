/**
 * GET /api/cron/email/journey          every 30 minutes (vercel.json)
 * GET /api/cron/email/journey?dry=1    count who is due; send nothing
 *
 * Sends the account-journey emails (api/_lib/emailJourney.js), then the
 * owner's test series if one is pending (api/_lib/emailTestSeries.js).
 * Set EMAIL_JOURNEY=off to hold them without a deploy.
 */
import { runEmailJourney } from '../../_lib/emailJourney.js';
import { runPendingTestSeries } from '../../_lib/emailTestSeries.js';
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = String(req.headers?.authorization || '');
    if ((header.startsWith('Bearer ') ? header.slice(7) : null) !== secret) return res.status(401).json({ error: 'Unauthorized.' });
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const dry = url.searchParams.get('dry') === '1' || String(process.env.EMAIL_JOURNEY || '').toLowerCase() === 'off';
  try {
    const journey = await runEmailJourney({ dry });
    // The owner's test series, when one has been asked for (api/_lib/emailTestSeries.js).
    let testSeries = null;
    try { testSeries = await runPendingTestSeries({ sb: getSupabaseAdmin() }); } catch (err) { console.error('[cron/email/journey] test series failed:', err?.message || err); }
    return res.status(200).json(testSeries ? { ...journey, testSeries } : journey);
  } catch (err) {
    console.error('[cron/email/journey] failed:', err?.message || err);
    return res.status(500).json({ ok: false, error: err?.message || 'failed' });
  }
}
