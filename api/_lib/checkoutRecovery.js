/**
 * Checkout reminder — one email when a Pro checkout is abandoned.
 *
 * Stripe sends `checkout.session.expired` when a Checkout Session runs out
 * unpaid. Sessions are created with `after_expiration.recovery` on
 * (api/stripe/create-checkout-session.js), so the expired session carries a
 * link that reopens the same checkout. This sends that link, once.
 *
 * It does not send when:
 *   - the session has no recovery link or no Supabase user on it
 *   - the session was itself opened from a reminder (no chains of reminders)
 *   - the account is Pro by now
 *   - the account already got a reminder in the last REMINDER_GAP_DAYS
 *
 * Never throws: a reminder must not make a Stripe webhook fail.
 */

import { getSupabaseAdmin } from './supabaseAdmin.js';
import { sendEmail } from './sendEmail.js';
import { effectivePlanTier } from './entitlements.js';
import { captureEvent } from './posthogServer.js';
import { renderHTML, renderText, getSubject } from '../../src/emails/templates/checkoutRecovery.js';

export const RECOVERY_TYPE = 'checkout_recovery';
export const REMINDER_GAP_DAYS = 30;
/** How long a new Checkout Session stays open before Stripe expires it (Stripe's minimum is 30 minutes). */
export const CHECKOUT_OPEN_MINUTES = 60;

/** Session options that make an abandoned checkout recoverable. */
export function recoveryOptions(now = Date.now()) {
  return {
    expires_at: Math.floor(now / 1000) + CHECKOUT_OPEN_MINUTES * 60,
    after_expiration: { recovery: { enabled: true, allow_promotion_codes: true } },
  };
}

/** Keep a client-supplied placement to a short, safe label for Stripe metadata. */
export function cleanPlacement(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40);
}

async function record(userId, event, properties) {
  try {
    await Promise.race([
      captureEvent({ distinctId: userId, event, properties: { ...properties, source: 'stripe_webhook' } }),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch { /* analytics never blocks */ }
}

/**
 * @param {object} session  the Checkout Session from a `checkout.session.expired` event
 * @returns {Promise<{ sent: boolean, reason?: string }>}
 */
export async function sendCheckoutRecovery(session, { sb: sbArg, send = sendEmail, track = record, now = new Date() } = {}) {
  try {
    const url = session?.after_expiration?.recovery?.url;
    const userId = session?.metadata?.supabase_user_id;
    if (session?.mode !== 'subscription') return { sent: false, reason: 'not_subscription' };
    if (!url) return { sent: false, reason: 'no_recovery_link' };
    if (!userId) return { sent: false, reason: 'no_user' };
    if (session.recovered_from) return { sent: false, reason: 'already_a_recovery' };

    const sb = sbArg || getSupabaseAdmin();
    const { data: profile } = await sb
      .from('profiles')
      .select('id, display_name, plan_tier, subscription_status')
      .eq('id', userId)
      .maybeSingle();
    if (!profile) return { sent: false, reason: 'no_profile' };
    if (effectivePlanTier(profile) === 'pro') return { sent: false, reason: 'already_pro' };

    const since = new Date(now.getTime() - REMINDER_GAP_DAYS * 86_400_000).toISOString();
    const { data: earlier } = await sb
      .from('email_send_log')
      .select('id')
      .eq('digest_type', RECOVERY_TYPE)
      .eq('user_id', userId)
      .gte('sent_at', since)
      .limit(1);
    if (earlier?.length) return { sent: false, reason: 'already_reminded' };

    const { data } = await sb.auth.admin.getUserById(userId);
    const email = data?.user?.email;
    if (!email) return { sent: false, reason: 'no_email' };

    const placement = cleanPlacement(session.metadata?.placement);
    const args = { displayName: profile.display_name || '', recoveryUrl: url, userId, placement };
    await send({ to: email, subject: getSubject(args), html: renderHTML(args), text: renderText(args) });
    await sb.from('email_send_log').insert({
      digest_type: RECOVERY_TYPE, user_id: userId, email, sent_at: now.toISOString(),
      run_mode: 'webhook', metadata: { session: session.id, placement },
    });
    await track(userId, 'checkout_recovery_sent', { plan: 'pro', placement });
    console.log(`[checkoutRecovery] sent user=${userId.slice(0, 8)}…`);
    return { sent: true };
  } catch (err) {
    console.error('[checkoutRecovery] failed:', err?.message || err);
    return { sent: false, reason: 'error' };
  }
}
