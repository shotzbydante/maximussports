/**
 * GET /api/cron/email/journey          every 30 minutes (vercel.json)
 * GET /api/cron/email/journey?dry=1    count who is due; send nothing
 *
 * Sends the account-journey emails (api/_lib/emailJourney.js).
 * Set EMAIL_JOURNEY=off to hold them without a deploy.
 */
import { runEmailJourney } from '../../_lib/emailJourney.js';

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
    return res.status(200).json(await runEmailJourney({ dry }));
  } catch (err) {
    console.error('[cron/email/journey] failed:', err?.message || err);
    return res.status(500).json({ ok: false, error: err?.message || 'failed' });
  }
}
