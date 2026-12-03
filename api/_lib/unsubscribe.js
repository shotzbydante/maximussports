/**
 * Unsubscribe links: switch one email off without signing in.
 *
 * Each link carries the account id, the preference key and a signature made
 * with a server secret, so it works for that account and that email only and
 * cannot be forged for someone else. The link opens a page with one button
 * (mail scanners follow links, so opening it must not change anything); the
 * button, or a mail app's one-click unsubscribe, posts to the same address.
 *
 * With no secret configured there is no link, and emails fall back to
 * "Manage preferences" in Settings.
 */

import { createHmac, timingSafeEqual } from 'node:crypto';
import { EMAIL_NAMES, SITE } from '../../src/emails/kit.js';

const secret = () => process.env.EMAIL_LINK_SECRET || process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export function signUnsubscribe(userId, prefKey, key = secret()) {
  if (!key || !userId || !prefKey) return '';
  return createHmac('sha256', key).update(`unsub:${userId}:${prefKey}`).digest('base64url').slice(0, 32);
}

export function verifyUnsubscribe(userId, prefKey, sig, key = secret()) {
  if (!Object.hasOwn(EMAIL_NAMES, String(prefKey))) return false;
  const want = signUnsubscribe(userId, prefKey, key);
  if (!want || typeof sig !== 'string' || sig.length !== want.length) return false;
  try { return timingSafeEqual(Buffer.from(want), Buffer.from(sig)); } catch { return false; }
}

/** The link for one account and one email, or '' when it cannot be signed. */
export function unsubscribeUrl(userId, prefKey, key = secret()) {
  const sig = signUnsubscribe(userId, prefKey, key);
  if (!sig || !Object.hasOwn(EMAIL_NAMES, String(prefKey))) return '';
  return `${SITE}/api/email/unsubscribe?u=${encodeURIComponent(userId)}&e=${encodeURIComponent(prefKey)}&s=${sig}`;
}

/** Headers that give Gmail, Yahoo and Apple Mail their own unsubscribe button. */
export function unsubscribeHeaders(url) {
  if (!url) return undefined;
  return { 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' };
}
