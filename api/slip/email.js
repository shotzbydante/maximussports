/**
 * POST /api/slip/email
 *
 * Emails the signed-in person their own bet slip. The slip is read from
 * `slip_items` for the caller and sent only to the caller's account address:
 * the request cannot name a recipient or supply the content.
 *
 * Body: { timeZone?: string }   (IANA zone, for game times)
 * Auth: Bearer <supabase-access-token>
 */

import { verifyUserToken, getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { sendEmail } from '../_lib/sendEmail.js';
import { getSubject, renderHTML, renderText } from '../../src/emails/templates/betSlip.js';

const MAX_ITEMS = 25;
const MIN_GAP_MS = 60 * 1000;
const LOG_TYPE = 'bet_slip';

export function safeTimeZone(tz) {
  if (typeof tz !== 'string' || tz.length > 64) return undefined;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return undefined; }
}

export const rowToItem = (row) => ({
  ...(row.snapshot && typeof row.snapshot === 'object' ? row.snapshot : {}),
  sport: row.sport,
  pick_key: row.pick_key,
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) return res.status(401).json({ ok: false, error: 'Sign in to email your slip.' });

  let user;
  try { user = await verifyUserToken(token); }
  catch { return res.status(503).json({ ok: false, error: 'Sign-in is unavailable right now.' }); }
  if (!user?.email) return res.status(401).json({ ok: false, error: 'Sign in to email your slip.' });
  if (!user.email_confirmed_at) return res.status(403).json({ ok: false, error: 'Confirm your email address first.' });

  let sb;
  try { sb = getSupabaseAdmin(); }
  catch { return res.status(503).json({ ok: false, error: 'The slip is unavailable right now.' }); }

  // One send a minute per person, read from the send log so it holds across servers.
  const since = new Date(Date.now() - MIN_GAP_MS).toISOString();
  const { data: recent } = await sb.from('email_send_log').select('id')
    .eq('digest_type', LOG_TYPE).eq('user_id', user.id).gte('sent_at', since).limit(1);
  if (recent?.length) {
    return res.status(429).json({ ok: false, error: 'That was just sent. Give it a minute before sending again.' });
  }

  const { data, error } = await sb.from('slip_items').select('sport, pick_key, snapshot, added_at')
    .eq('user_id', user.id).is('cleared_at', null).order('added_at').limit(MAX_ITEMS);
  if (error) return res.status(503).json({ ok: false, error: 'The slip is unavailable right now.' });
  const items = (data || []).map(rowToItem);
  if (items.length === 0) return res.status(400).json({ ok: false, error: 'Your slip is empty.' });

  const timeZone = safeTimeZone(req.body?.timeZone);
  try {
    await sendEmail({
      to: user.email,
      subject: getSubject({ items }),
      html: renderHTML({ items, userId: user.id, timeZone }),
      text: renderText({ items, timeZone }),
    });
  } catch {
    return res.status(502).json({ ok: false, error: 'The email did not send. Try again in a minute.' });
  }

  const { error: logError } = await sb.from('email_send_log').insert({
    digest_type: LOG_TYPE, user_id: user.id, email: user.email, sent_at: new Date().toISOString(),
    run_mode: 'user', metadata: { count: items.length, sports: [...new Set(items.map((i) => i.sport))] },
  });
  if (logError) console.error(`[slip/email] log failed: ${logError.message}`);

  return res.status(200).json({ ok: true, count: items.length });
}
