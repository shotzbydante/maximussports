import { describe, it, expect } from 'vitest';
import { sendCheckoutRecovery, recoveryOptions, cleanPlacement, CHECKOUT_OPEN_MINUTES, RECOVERY_TYPE } from './checkoutRecovery.js';
import { renderHTML, renderText, getSubject, benefitsFor } from '../../src/emails/templates/checkoutRecovery.js';

const NOW = new Date('2026-11-29T10:40:00Z');
const URL = 'https://buy.stripe.com/r/live_abc123';
const session = (extra = {}) => ({
  id: 'cs_live_1', mode: 'subscription', recovered_from: null,
  metadata: { supabase_user_id: 'user-1234-5678', placement: 'nfl_picks_alerts' },
  after_expiration: { recovery: { enabled: true, url: URL } },
  ...extra,
});

/** A stand-in for the Supabase client. */
function fakeDb({ profile = { id: 'user-1234-5678', display_name: 'Ty', plan_tier: 'free', subscription_status: 'inactive' }, earlier = [] } = {}) {
  const logs = [];
  const chain = (result) => {
    const q = { select: () => q, eq: () => q, gte: () => q, limit: () => Promise.resolve(result), maybeSingle: () => Promise.resolve(result) };
    return q;
  };
  return {
    logs,
    from(table) {
      if (table === 'profiles') return chain({ data: profile, error: null });
      return { ...chain({ data: earlier, error: null }), insert: (row) => { logs.push(row); return Promise.resolve({ error: null }); } };
    },
    auth: { admin: { getUserById: () => Promise.resolve({ data: { user: { email: 'ty@example.com' } } }) } },
  };
}
const run = (s, db, sent = [], events = []) => sendCheckoutRecovery(s, {
  sb: db, now: NOW, send: (m) => { sent.push(m); return Promise.resolve({ id: 'e1' }); }, track: (...a) => { events.push(a); return Promise.resolve(); },
});

describe('checkout session settings', () => {
  it('turns recovery on and expires the session after the open window', () => {
    const o = recoveryOptions(Date.parse('2026-11-29T09:39:15Z'));
    expect(o.after_expiration.recovery.enabled).toBe(true);
    expect(o.expires_at).toBe(Math.floor(Date.parse('2026-11-29T09:39:15Z') / 1000) + CHECKOUT_OPEN_MINUTES * 60);
    expect(CHECKOUT_OPEN_MINUTES).toBeGreaterThanOrEqual(30); // Stripe's minimum
  });
  it('keeps placement to a short safe label', () => {
    expect(cleanPlacement('nfl_picks_alerts')).toBe('nfl_picks_alerts');
    expect(cleanPlacement('<script>Ask Answer!')).toBe('scriptaskanswer');
    expect(cleanPlacement(undefined)).toBe('');
    expect(cleanPlacement('x'.repeat(90))).toHaveLength(40);
  });
});

describe('sendCheckoutRecovery', () => {
  it('sends one reminder with the Stripe recovery link and logs it', async () => {
    const db = fakeDb(); const sent = []; const events = [];
    const result = await run(session(), db, sent, events);
    expect(result).toEqual({ sent: true });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('ty@example.com');
    expect(sent[0].html).toContain(URL);
    expect(sent[0].text).toContain(URL);
    expect(db.logs[0]).toMatchObject({ digest_type: RECOVERY_TYPE, user_id: 'user-1234-5678', metadata: { session: 'cs_live_1', placement: 'nfl_picks_alerts' } });
    expect(events[0][1]).toBe('checkout_recovery_sent');
  });
  it.each([
    ['no recovery link', session({ after_expiration: null }), undefined, 'no_recovery_link'],
    ['no user on the session', session({ metadata: {} }), undefined, 'no_user'],
    ['a one-off payment', session({ mode: 'payment' }), undefined, 'not_subscription'],
    ['a session opened from a reminder', session({ recovered_from: 'cs_live_0' }), undefined, 'already_a_recovery'],
    ['an account that is Pro by now', session(), { profile: { id: 'u', plan_tier: 'pro', subscription_status: 'active' } }, 'already_pro'],
    ['an account reminded recently', session(), { earlier: [{ id: 9 }] }, 'already_reminded'],
    ['a missing profile', session(), { profile: null }, 'no_profile'],
  ])('does not send for %s', async (_name, s, dbOpts, reason) => {
    const db = fakeDb(dbOpts); const sent = [];
    expect(await run(s, db, sent)).toEqual({ sent: false, reason });
    expect(sent).toHaveLength(0);
    expect(db.logs).toHaveLength(0);
  });
  it('never throws when sending fails', async () => {
    const db = fakeDb();
    const result = await sendCheckoutRecovery(session(), { sb: db, now: NOW, send: () => Promise.reject(new Error('resend down')), track: () => Promise.resolve() });
    expect(result).toEqual({ sent: false, reason: 'error' });
    expect(db.logs).toHaveLength(0);
  });
});

describe('the reminder email', () => {
  const args = { displayName: 'Ty <b>', recoveryUrl: URL, userId: 'u1', placement: 'nfl_picks_alerts' };
  it('says nothing was charged, gives the price and says it is the only reminder', () => {
    const html = renderHTML(args);
    expect(html).toContain('Nothing was charged');
    expect(html).toContain('$7.99 a month');
    expect(html).toContain('only reminder');
    expect(html).toContain('1-800-GAMBLER');
    expect(html).toContain('Ty &lt;b&gt;');
    expect(html).not.toContain('Ty <b>');
    expect(getSubject()).toBe('Your Maximus Pro checkout is still open');
  });
  it('leads with the benefit the checkout started from', () => {
    expect(benefitsFor('nfl_picks_alerts')[0][0]).toBe('Pick alerts');
    expect(benefitsFor('ask_answer')[0][0]).toBe('More of Ask Maximus');
    expect(benefitsFor('')[0][0]).toBe('Pick alerts');
  });
  it('makes no promise about winning', () => {
    const body = (renderHTML(args) + renderText(args)).replace(/<style[\s\S]*?<\/style>/g, '');
    expect(body).not.toMatch(/guaranteed\b|sure thing|can't lose|beat the books|lock of/i);
    expect(body).toContain('Picks are not guarantees');
  });
  it('falls back to Settings when there is no link', () => {
    expect(renderText({})).toContain('https://maximussports.ai/settings');
  });
});
