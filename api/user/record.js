/**
 * GET /api/user/record
 *
 * The signed-in person's own record (api/_lib/myRecord.js): the picks they
 * saved to their slip and the recommended picks they opened over the last
 * 30 days, each graded at the line they had. Free and Pro alike.
 *
 * Auth: Bearer <supabase-access-token>
 */
import { verifyUserToken, getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { loadMyRecord } from '../_lib/myRecord.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const auth = String(req.headers.authorization || '');
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : null;
  if (!token) return res.status(401).json({ ok: false, error: 'Sign in to see your record.' });
  const user = await verifyUserToken(token).catch(() => null);
  if (!user?.id) return res.status(401).json({ ok: false, error: 'Sign in to see your record.' });

  try {
    const record = await loadMyRecord(getSupabaseAdmin(), user.id);
    return res.status(200).json({ ok: true, record });
  } catch (err) {
    console.error('[api/user/record] failed:', err?.message || err);
    return res.status(503).json({ ok: false, error: 'Your record is unavailable right now. Try again in a minute.' });
  }
}
