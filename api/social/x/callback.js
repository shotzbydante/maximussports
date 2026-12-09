/**
 * GET /api/social/x/callback
 *
 * X sends the owner back here after "Connect with X". The state must match the
 * one the dashboard started (sealed in social_settings, 10 minutes); the code
 * is swapped for tokens, which are stored sealed. Then back to the dashboard.
 * Must be listed exactly as a Callback URI in the X Developer Console:
 * https://maximussports.ai/api/social/x/callback
 */
import { getSupabaseAdmin } from '../../_lib/supabaseAdmin.js';
import { finishXConnect, readSettings } from '../../_lib/social/store.js';

function back(res, key, message) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  res.writeHead(303, { Location: `/dashboard/social?${key}=${encodeURIComponent(String(message).slice(0, 240))}` });
  res.end();
}

export default async function handler(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const p = url.searchParams;
  if (p.get('error')) return back(res, 'error', p.get('error') === 'access_denied' ? 'X was not connected: the request was declined on X.' : `X was not connected (${p.get('error')}).`);
  const state = p.get('state') || '';
  const code = p.get('code') || '';
  if (!state || !code) return back(res, 'error', 'The X sign-in did not come back complete. Press Connect with X again.');
  const db = getSupabaseAdmin();
  try {
    const r = await finishXConnect(db, state, code);
    return back(res, 'notice', `X connected as @${r.username}.${r.credits ? ` Credit balance: $${r.credits.total.toFixed(2)}.` : ''}`);
  } catch (e) {
    // The callback link opened a second time (reload, back button, browser history) after a
    // sign-in that already worked: the one-time state is used up, but X is connected. Say so.
    if (e?.code === 'x_state') {
      const s = await readSettings(db).catch(() => null);
      if (s?.x_refresh_sealed && s.x_username) return back(res, 'notice', `X is connected as @${s.x_username}. (That sign-in link was already used, so nothing changed.)`);
    }
    return back(res, 'error', `X was not connected: ${e?.message || 'try again.'}`);
  }
}
