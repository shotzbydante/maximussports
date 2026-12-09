/**
 * The signed-out half of signing up: ask for the confirmation email, then
 * confirm the address with either the emailed link or the emailed code.
 *
 * The code exists for in-app browsers. Someone who taps through from
 * Instagram or Facebook is in that app's own browser; the link in the email
 * opens in Safari or Chrome, which knows nothing about the page they started
 * on. Typing the code finishes the sign-up where it began.
 *
 * Nothing here touches React, so it can be tested on its own.
 */

/** The server sends at most one email per address per minute. */
export const RESEND_COOLDOWN_SECONDS = 60;

/** A request that has not answered by now is treated as failed. */
export const SEND_TIMEOUT_MS = 20000;

/** Where a guest is sent after signing up when the link they came through did not say. */
export const DEFAULT_AFTER_SIGNUP = '/nfl/insights';

/** A same-site path, or null. Blocks other hosts and schemes. */
export function safeNext(raw) {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length >= 512) return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null;
  if (/^[a-z]+:/i.test(raw)) return null;
  return raw;
}

/** The ?next= of the sign-up page, if it is one we will follow. */
export function nextFromSearch(search) {
  try {
    return safeNext(new URLSearchParams(search || '').get('next'));
  } catch {
    return null;
  }
}

/** The page that finishes a sign-in and routes a new account into setup. */
export function callbackPath(next) {
  const n = safeNext(next);
  return n ? `/auth/callback?next=${encodeURIComponent(n)}` : '/auth/callback';
}

/**
 * How long the emailed code is. Supabase sets it (Auth settings, email OTP
 * length) and this project issues 8 digits. Until December 2026 the page
 * assumed 6: it sent the code by itself after the sixth digit, every one of
 * those tries failed as "expired", and most people gave up there. If the
 * Supabase setting changes, change this and the copy follows.
 */
export const CODE_LENGTH = 8;

/** The code as the page writes it in copy, e.g. "8-digit". */
export const CODE_WORD = `${CODE_LENGTH}-digit`;

/** The whole code has arrived (typed, pasted or tapped in from the keyboard): send it. */
export function isFullCode(code) {
  return String(code ?? '').length === CODE_LENGTH;
}

/** Digits only, capped at the longest code Supabase issues. */
export function cleanCode(raw) {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 10);
}

export function isCompleteCode(code) {
  return /^\d{6,10}$/.test(code);
}

/**
 * Ask the server to email the link and code.
 * Resolves to { ok } and never throws. When not ok, `reason` is one of:
 *   invalid      the server would not take the address
 *   throttled    an email went to this address under a minute ago (it is on its way)
 *   send_failed  Supabase or the mail service failed
 *   server       any other non-2xx answer
 *   timeout | network
 */
export async function requestSignupEmail({ email, next, fetchImpl = fetch, timeoutMs = SEND_TIMEOUT_MS }) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetchImpl('/api/auth/send-confirm-signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, next: safeNext(next) }),
      signal: controller?.signal,
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body?.ok !== false) return { ok: true };
    const reason = ['invalid', 'throttled', 'send_failed'].includes(body?.reason) ? body.reason : 'server';
    return { ok: false, reason };
  } catch (err) {
    return { ok: false, reason: err?.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** A throttled resend means an email is already on its way: carry on to the code step. */
export function sendCountsAsSent(result) {
  return Boolean(result?.ok || result?.reason === 'throttled');
}

/** What to tell someone whose email did not go out. */
export function sendErrorMessage(reason) {
  if (reason === 'invalid') return 'That does not look like an email address. Check it and try again.';
  if (reason === 'timeout') return 'That took too long. Check your connection and try again.';
  if (reason === 'network') return 'Could not reach the server. Check your connection and try again.';
  return 'We could not send the email just now. Try again in a moment.';
}

/** What to tell someone whose code did not work. */
export function codeErrorMessage(reason) {
  // Supabase answers "expired" for a mistyped code too, so this does not claim to know which.
  if (reason === 'expired' || reason === 'invalid') return `That code did not work. Check all ${CODE_LENGTH} digits against the newest email from us, or tap “Resend code” for a new one.`;
  if (reason === 'network') return 'Could not reach the server. Check your connection and try again.';
  return 'Could not confirm that code. Try again, or tap the button in the email.';
}

/**
 * Confirm the address with the emailed code. On success the Supabase client
 * holds the session, exactly as if the emailed link had been opened here.
 * Resolves to { ok } and never throws.
 */
export async function verifySignupCode({ supabase, email, code }) {
  const token = cleanCode(code);
  if (!supabase) return { ok: false, reason: 'unavailable' };
  if (!isCompleteCode(token)) return { ok: false, reason: 'invalid' };
  try {
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: 'email' });
    if (error || !data?.session) {
      const msg = String(error?.message || '').toLowerCase();
      const code_ = String(error?.code || '').toLowerCase();
      if (code_ === 'otp_expired' || msg.includes('expired')) return { ok: false, reason: 'expired' };
      if (msg.includes('invalid') || msg.includes('not found')) return { ok: false, reason: 'invalid' };
      if (msg.includes('fetch') || msg.includes('network')) return { ok: false, reason: 'network' };
      return { ok: false, reason: 'other' };
    }
    return { ok: true, user: data.user ?? data.session.user };
  } catch {
    return { ok: false, reason: 'network' };
  }
}
