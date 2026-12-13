/**
 * GET /api/cron/email/called-it          daily, after the night's grading (vercel.json)
 * GET /api/cron/email/called-it?dry=1    count who is due; write and send nothing
 *
 * Called-it alerts (api/_lib/calledIt.js). Held by default: nothing is sent
 * or written until CALLED_IT_ALERTS=on is set, so a deploy alone never
 * contacts anyone.
 */
import { runCalledIt } from '../../_lib/calledIt.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = String(req.headers?.authorization || '');
    if ((header.startsWith('Bearer ') ? header.slice(7) : null) !== secret) return res.status(401).json({ error: 'Unauthorized.' });
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const live = String(process.env.CALLED_IT_ALERTS || '').toLowerCase() === 'on';
  const dry = url.searchParams.get('dry') === '1' || !live;
  try {
    return res.status(200).json({ ...(await runCalledIt({ dry })), held: !live });
  } catch (err) {
    console.error('[cron/email/called-it] failed:', err?.message || err);
    return res.status(500).json({ ok: false, error: err?.message || 'failed' });
  }
}
