/**
 * POST /api/auth/send-confirm-signup
 *
 * Generates a Supabase magic-link for the given email (via the Admin API so
 * we control the email) and sends a branded Maximus confirmation email via Resend.
 *
 * Security design:
 *  - No user enumeration: a new address and an existing one get the same answer.
 *    The answer does say whether the email went out, because the page has to
 *    tell someone when it did not; that does not depend on the account.
 *  - redirectTo is server-side fixed — no user-supplied redirect targets
 *  - In-memory throttle (per email, 60 s) prevents accidental rapid re-sends
 *  - Errors are logged server-side only; generic response to client
 *  - The email carries the link and the same token as a short code. Either
 *    one confirms the address; using one spends the other.
 *
 * Input:  POST { email: string, next?: string }
 * Output: 200 { ok: true }                          the email was handed to Resend
 *         400 { ok: false, reason: 'invalid' }     not an email address
 *         429 { ok: false, reason: 'throttled' }   one went to this address under a minute ago
 *         502 { ok: false, reason: 'send_failed' } Supabase or Resend failed
 *
 * Until December 2026 this always answered { ok: true }, so the page said
 * "check your inbox" even when nothing was sent, and no failure was ever counted.
 */

import { getSupabaseAdmin } from '../_lib/supabaseAdmin.js';
import { sendEmail }        from '../_lib/sendEmail.js';
import { renderHTML, renderText, getSubject } from '../../src/emails/templates/confirmSignup.js';
import { normalizeEmail, emailProblem, emailProvider } from '../../src/features/account/emailAddress.js';
import { CODE_LENGTH } from '../../src/features/account/signupFlow.js';

// ── In-memory throttle (best-effort — resets on Vercel cold starts) ──────────
// Prevents accidental double-sends within a 60 s window.
// For production-grade rate-limiting, swap with Vercel KV / Upstash.
const _throttle = new Map(); // Map<normalizedEmail, timestampMs>
const THROTTLE_MS = 60 * 1000; // 60 seconds

function isThrottled(email) {
  const last = _throttle.get(email);
  return last !== undefined && Date.now() - last < THROTTLE_MS;
}

function setThrottled(email) {
  _throttle.set(email, Date.now());
  // Prune stale entries to prevent unbounded memory growth on long-lived instances
  if (_throttle.size > 500) {
    const cutoff = Date.now() - THROTTLE_MS * 2;
    for (const [k, v] of _throttle) {
      if (v < cutoff) _throttle.delete(k);
    }
  }
}

// ── Handler ───────────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { email, next } = req.body || {};

  // Sanitize `next`: must be a relative path, no scheme, no protocol-relative.
  let safeNext = null;
  if (typeof next === 'string' && next.length > 0 && next.length < 512) {
    if (next.startsWith('/') && !next.startsWith('//') && !/^[a-z]+:/i.test(next)) {
      safeNext = next;
    }
  }

  // Same cleaning and check as the page, so the two never disagree.
  const normalised = normalizeEmail(email).email;
  const problem = emailProblem(normalised);
  if (problem) {
    return res.status(400).json({ ok: false, reason: 'invalid' });
  }

  if (isThrottled(normalised)) {
    return res.status(429).json({ ok: false, reason: 'throttled' });
  }
  setThrottled(normalised);

  try {
    const sb = getSupabaseAdmin();

    // Magic link returns to /auth/callback which handles session restoration,
    // new-user onboarding routing, and destination preservation.
    const APP_URL   = process.env.APP_URL || process.env.VITE_APP_URL || 'https://maximussports.ai';
    const redirectTo = safeNext
      ? `${APP_URL}/auth/callback?next=${encodeURIComponent(safeNext)}`
      : `${APP_URL}/auth/callback`;

    // Generate a magic link using the Admin API (does NOT send Supabase's default email)
    const { data, error } = await sb.auth.admin.generateLink({
      type: 'magiclink',
      email: normalised,
      options: { redirectTo },
    });

    if (error || !data?.properties?.action_link) {
      console.error('[send-confirm-signup] generateLink failed:', error?.message ?? 'missing action_link', 'provider=', emailProvider(normalised));
      _throttle.delete(normalised); // let them try again straight away
      return res.status(502).json({ ok: false, reason: 'send_failed' });
    }

    const confirmUrl = data.properties.action_link;

    // The same token as a short code. Someone who signs up inside Instagram
    // or Facebook opens the email link in a different browser, where the
    // sign-up they started is not; typing the code finishes it where they are.
    // Only digits are ever put in the email.
    const rawCode = String(data.properties.email_otp ?? '');
    const code = /^\d{4,10}$/.test(rawCode) ? rawCode : '';
    // The page sends the code by itself at CODE_LENGTH digits. If Supabase's
    // OTP length setting changes, every auto-sent code fails: say so loudly.
    if (code && code.length !== CODE_LENGTH) {
      console.error(`[send-confirm-signup] code is ${code.length} digits but the page expects ${CODE_LENGTH}: update CODE_LENGTH in src/features/account/signupFlow.js`);
    }

    // Render branded email
    const html    = renderHTML({ confirmUrl, code });
    const text    = renderText({ confirmUrl, code });
    const subject = getSubject({ code });

    await sendEmail({ to: normalised, subject, html, text });

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[send-confirm-signup] error:', err?.message ?? err, 'provider=', emailProvider(normalised));
    _throttle.delete(normalised);
    return res.status(502).json({ ok: false, reason: 'send_failed' });
  }
}
