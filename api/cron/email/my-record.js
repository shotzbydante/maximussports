/**
 * GET /api/cron/email/my-record          Sunday morning (vercel.json)
 * GET /api/cron/email/my-record?dry=1    count who is due; write and send nothing
 *
 * My Record weekly (api/_lib/myRecordWeekly.js). Held by default: nothing is
 * sent or written until MY_RECORD_EMAIL=on is set, so a deploy alone never
 * contacts anyone.
 */
import { runMyRecordWeekly } from '../../_lib/myRecordWeekly.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const header = String(req.headers?.authorization || '');
    if ((header.startsWith('Bearer ') ? header.slice(7) : null) !== secret) return res.status(401).json({ error: 'Unauthorized.' });
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const live = String(process.env.MY_RECORD_EMAIL || '').toLowerCase() === 'on';
  const dry = url.searchParams.get('dry') === '1' || !live;
  try {
    return res.status(200).json({ ...(await runMyRecordWeekly({ dry })), held: !live });
  } catch (err) {
    console.error('[cron/email/my-record] failed:', err?.message || err);
    return res.status(500).json({ ok: false, error: err?.message || 'failed' });
  }
}
