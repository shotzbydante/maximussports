import { describe, it, expect } from 'vitest';
import { dueLeads, LEAD_MAX_SENDS, optoutType } from './emailLeads.js';

const now = Date.parse('2026-12-06T14:00:00Z');
const daysAgo = (d) => new Date(now - d * 86_400_000).toISOString();
const user = (id, extra = {}) => ({ id, email: `${id}@gmail.com`, created_at: daysAgo(1), email_confirmed_at: null, ...extra });

describe('dueLeads', () => {
  it('takes an unconfirmed sign-up with no profile from the last 30 days', () => {
    expect(dueLeads([user('a')], {}, now).map((u) => u.id)).toEqual(['a']);
  });

  it('leaves out confirmed accounts, profile rows, test aliases and old sign-ups', () => {
    const users = [
      user('confirmed', { email_confirmed_at: daysAgo(1) }),
      user('profiled'),
      user('alias', { email: 'x+test@gmail.com' }),
      user('old', { created_at: daysAgo(31) }),
      user('noemail', { email: null }),
    ];
    expect(dueLeads(users, { profiles: { profiled: { id: 'profiled' } } }, now)).toEqual([]);
  });

  it('stops after the allowed number of sends, and for anyone who opted out', () => {
    const users = [user('done'), user('once'), user('out')];
    const sends = new Map([['done', LEAD_MAX_SENDS], ['once', 1]]);
    const got = dueLeads(users, { sends, optedOut: new Set(['out']) }, now).map((u) => u.id);
    expect(got).toEqual(['once']);
  });

  it('names the opt-out row after the email', () => {
    expect(optoutType('nfl_picks')).toBe('nfl_picks_optout');
  });
});
