/**
 * /api/email/unsubscribe?u=<account>&e=<preference key>&s=<signature>
 *
 * GET  shows a page with one button. Nothing changes until it is pressed.
 * POST switches that one email off for that account. A mail app's one-click
 *      unsubscribe posts here too.
 *
 * No sign-in: the signature is the proof (see api/_lib/unsubscribe.js).
 */

import { optoutType } from '../_lib/emailLeads.js';
import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { verifyUnsubscribe } from '../_lib/unsubscribe.js';
import { EMAIL_NAMES, COLOR, FONT, SITE, esc } from '../../src/emails/kit.js';

function page({ title, body, status = 200 }, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(status).send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(title)} | Maximus Sports</title></head>
<body style="margin:0;background:${COLOR.page};font-family:${FONT};color:${COLOR.ink};">
  <div style="max-width:440px;margin:0 auto;padding:48px 20px;">
    <img src="${SITE}/brand/logo-navy.png" alt="Maximus Sports" width="124" style="display:block;width:124px;height:auto;margin:0 0 28px;" />
    <div style="background:#fff;border:1px solid ${COLOR.hair};border-radius:14px;padding:24px;">
      <h1 style="margin:0 0 10px;font-size:22px;line-height:28px;letter-spacing:-0.02em;">${esc(title)}</h1>
      ${body}
    </div>
  </div>
</body></html>`);
}

const p = (html) => `<p style="margin:0 0 16px;font-size:15px;line-height:22px;color:${COLOR.ink2};">${html}</p>`;
const settingsLink = `<a href="${SITE}/settings" style="color:${COLOR.blue};font-weight:700;text-decoration:none;">Manage all emails in Settings</a>`;

export default async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const userId = url.searchParams.get('u') || '';
  const prefKey = url.searchParams.get('e') || '';
  const sig = url.searchParams.get('s') || '';
  const name = EMAIL_NAMES[prefKey];

  if (!verifyUnsubscribe(userId, prefKey, sig)) {
    return page({ title: 'This link does not work', status: 400, body: p('It may have been cut off by your mail app.') + p(settingsLink) }, res);
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    return page({
      title: `Stop ${name}?`,
      body: `${p(`You will no longer get ${esc(name)} by email. Your account and your other emails stay as they are.`)}
      <form method="POST" action="${esc(url.pathname + url.search)}" style="margin:0 0 16px;">
        <button type="submit" style="display:block;width:100%;border:0;border-radius:8px;background:${COLOR.ink};color:#fff;font-family:${FONT};font-size:15px;font-weight:700;padding:13px 22px;cursor:pointer;">Stop ${esc(name)}</button>
      </form>${p(settingsLink)}`,
    }, res);
  }

  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const sb = getSupabaseAdmin();
    const { data: profile, error } = await sb.from('profiles').select('id, preferences').eq('id', userId).maybeSingle();
    if (error) throw new Error(error.message);
    if (profile) {
      const preferences = { ...(profile.preferences || {}), [prefKey]: false };
      const { error: upErr } = await sb.from('profiles').update({ preferences }).eq('id', userId);
      if (upErr) throw new Error(upErr.message);
    } else {
      // An unconfirmed sign-up has no profile row; emailLeads.js reads this instead.
      const { error: logErr } = await sb.from('email_send_log').insert({ user_id: userId, digest_type: optoutType(prefKey), sent_at: new Date().toISOString(), run_mode: 'unsubscribe', metadata: { lead: true } });
      if (logErr) throw new Error(logErr.message);
    }
    console.log(`[unsubscribe] ${prefKey} off for user=${userId.slice(0, 8)}…`);
    return page({ title: `${name} is off`, body: p('You will not get it again. Changed your mind? Switch it back on any time.') + p(settingsLink) }, res);
  } catch (err) {
    console.error('[unsubscribe] failed:', err?.message || err);
    return page({ title: 'That did not work', status: 500, body: p('We could not change your emails just now.') + p(settingsLink) }, res);
  }
}
