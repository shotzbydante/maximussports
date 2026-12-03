import { describe, it, expect, vi } from 'vitest';
import { buildSamples, runPendingTestSeries, LIVE_TYPES } from './emailTestSeries.js';
import { ADMIN_EMAIL } from './admin.js';

function fakeSb({ pending = [{ id: 'r1' }] } = {}) {
  const updates = [];
  const sb = {
    updates,
    from(table) {
      const q = { table, op: 'select', filters: {} };
      const api = {
        select() { return api; },
        update(v) { q.op = 'update'; q.values = v; return api; },
        eq(k, v) { q.filters[k] = v; return api; },
        ilike() { return api; },
        order() { return api; },
        limit() { return api; },
        maybeSingle: async () => ({ data: { display_name: 'Dante D' }, error: null }),
        then(resolve) {
          if (table === 'email_test_requests' && q.op === 'select') return resolve({ data: pending, error: null });
          if (q.op === 'update') { updates.push(q.values); return resolve({ data: [{ id: 'r1' }], error: null }); }
          return resolve({ data: [], error: null });
        },
      };
      return api;
    },
  };
  return sb;
}

describe('owner test series', () => {
  it('renders every sample with a marked subject and no working unsubscribe link', () => {
    const samples = buildSamples({ now: new Date('2026-12-03T20:00:00Z'), displayName: 'Dante' });
    expect(samples.map((s) => s.name)).toEqual(['welcome', 'confirm_reminder', 'follow_nudge', 'team_pick', 'invite', 'ncaam_team_digest']);
    for (const s of samples) {
      expect(s.subject.startsWith('[Test, sample] ')).toBe(true);
      expect(s.html.length).toBeGreaterThan(2000);
      expect(s.html).not.toContain('/api/email/unsubscribe');
    }
  });

  it('does nothing when no request is pending', async () => {
    const send = vi.fn();
    expect(await runPendingTestSeries({ sb: fakeSb({ pending: [] }), send, fetchImpl: vi.fn() })).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it('claims the request, sends only to the owner, and runs the live emails in owner-test mode', async () => {
    const sb = fakeSb();
    const send = vi.fn(async () => ({}));
    const fetchImpl = vi.fn(async () => ({ status: 200, json: async () => ({ sent: 1 }) }));
    const out = await runPendingTestSeries({ sb, send, fetchImpl, secret: 's', baseUrl: 'https://maximussports.ai' });
    expect(sb.updates[0]).toEqual({ status: 'sending' });
    expect(send).toHaveBeenCalledTimes(6);
    for (const [arg] of send.mock.calls) expect(arg.to).toBe(ADMIN_EMAIL);
    expect(fetchImpl.mock.calls.map(([u]) => u)).toEqual(LIVE_TYPES.map((t) => `https://maximussports.ai/api/email/run-daily?type=${t}&test=owner`));
    expect(out.sent).toHaveLength(6);
    expect(sb.updates[1].status).toBe('sent');
  });

  it('records a failed send and carries on', async () => {
    const sb = fakeSb();
    const send = vi.fn(async ({ subject }) => { if (subject.includes('Welcome')) throw new Error('boom'); });
    const out = await runPendingTestSeries({ sb, send, fetchImpl: vi.fn(async () => ({ status: 200, json: async () => ({}) })) });
    expect(out.failed).toEqual([{ name: 'welcome', error: 'boom' }]);
    expect(out.sent).toHaveLength(5);
    expect(sb.updates[1].status).toBe('partial');
  });
});
