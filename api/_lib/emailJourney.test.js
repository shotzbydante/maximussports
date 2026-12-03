import { describe, it, expect } from 'vitest';
import { dueConfirmReminders, dueFollowNudges, teamPickPlan, pickForEmail, runEmailJourney, MAX_PER_RUN } from './emailJourney.js';
import { confirmReminder, followNudge, teamPick } from '../../src/emails/templates/journey.js';
import { findVoiceIssues } from '../../src/features/contentStudio/voice.js';

const NOW = Date.parse('2026-12-03T20:00:00Z');
const hoursAgo = (h) => new Date(NOW - h * 3_600_000).toISOString();
const user = (id, { created = 48, confirmed = true, email = `${id}@example.com` } = {}) => ({ id, email, created_at: hoursAgo(created), email_confirmed_at: confirmed ? hoursAgo(created - 1) : null });

const team = (slug, shortName) => ({ slug, shortName, name: shortName });
const payload = { id: 'p1', pickRole: 'hero', selection: { label: 'Under 40.5' }, market: { type: 'total', priceAmerican: -105 }, book: { title: 'DraftKings' }, why: 'DraftKings paid -105; the fair price was -116.', matchup: { awayTeam: team('cardinals', 'ARI'), homeTeam: team('chiefs', 'KC'), startTime: '2026-12-06T18:00Z' } };

describe('confirm reminder', () => {
  it('goes once, a day after an unconfirmed sign-up, and not to old ones', () => {
    const users = [user('fresh', { created: 5, confirmed: false }), user('due', { created: 30, confirmed: false }), user('old', { created: 200, confirmed: false }), user('done', { created: 30 }), user('alias', { created: 30, confirmed: false, email: 'me+test@example.com' })];
    expect(dueConfirmReminders(users, new Set(), NOW).map((u) => u.id)).toEqual(['due']);
    expect(dueConfirmReminders(users, new Set(['due']), NOW)).toEqual([]);
  });
});

describe('follow nudge', () => {
  const ctx = (over = {}) => ({ followers: new Set(), sent: new Set(), profiles: new Map(), ...over });
  it('goes to a two-day-old confirmed account that follows nobody', () => {
    const users = [user('new', { created: 10 }), user('due', { created: 48 }), user('old', { created: 400 }), user('unconfirmed', { created: 48, confirmed: false })];
    expect(dueFollowNudges(users, ctx(), NOW).map((u) => u.id)).toEqual(['due']);
  });
  it('skips followers, people already asked, and people with emails off', () => {
    const users = [user('a'), user('b'), user('c')];
    const profiles = new Map([['c', { preferences: { global_briefing: false, nfl_picks: false } }]]);
    expect(dueFollowNudges(users, ctx({ followers: new Set(['a']), sent: new Set(['b']), profiles }), NOW)).toEqual([]);
  });
});

describe('a pick on a followed team', () => {
  const picks = [pickForEmail({ id: 'p1', payload })];
  const ctx = (over = {}) => ({ follows: new Map([['fan', ['chiefs']], ['other', ['bears']]]), profiles: new Map(), sent: new Set(), ...over });
  const users = [user('fan'), user('other'), user('nobody')];

  it('reaches only followers of a team in the game, once per pick', () => {
    const plan = teamPickPlan(picks, users, ctx());
    expect(plan.map((x) => x.user.id)).toEqual(['fan']);
    expect(plan[0].picks[0]).toMatchObject({ teamSlug: 'chiefs', pick: 'Under 40.5', price: '-105', book: 'DraftKings' });
    expect(teamPickPlan(picks, users, ctx({ sent: new Set(['fan:p1']) }))).toEqual([]);
  });

  it('skips Pro accounts with pick alerts, and anyone who switched it off', () => {
    const pro = new Map([['fan', { plan_tier: 'pro', subscription_status: 'active', preferences: {} }]]);
    expect(teamPickPlan(picks, users, ctx({ profiles: pro }))).toEqual([]);
    const off = new Map([['fan', { preferences: { nfl_team_picks: false } }]]);
    expect(teamPickPlan(picks, users, ctx({ profiles: off }))).toEqual([]);
    const picksOff = new Map([['fan', { preferences: { global_briefing: false } }]]);
    expect(teamPickPlan(picks, users, ctx({ profiles: picksOff }))).toEqual([]);
  });
});

describe('the journey emails', () => {
  it('render without gaps and in the house voice', () => {
    const pick = { ...pickForEmail({ id: 'p1', payload }), teamSlug: 'chiefs' };
    const all = [
      [confirmReminder, { confirmUrl: 'https://x.supabase.co/auth/v1/verify?token=abc' }],
      [followNudge, { displayName: 'Dante' }],
      [teamPick, { picks: [pick] }],
    ];
    for (const [tpl, args] of all) {
      const html = tpl.renderHTML(args);
      expect(html).not.toMatch(/undefined|NaN|\[object/);
      expect(tpl.getSubject(args)).toBeTruthy();
      expect(findVoiceIssues(tpl.renderText(args))).toEqual([]);
    }
    expect(teamPick.getSubject({ picks: [pick] })).toBe('Maximus has a pick on the Chiefs game');
    expect(teamPick.renderHTML({ picks: [pick] })).toContain('/nfl/teams/chiefs?utm_source=email');
    expect(teamPick.renderHTML({ picks: [pick], isPro: true })).not.toContain('pro_band');
    expect(followNudge.renderHTML({})).toContain('utm_campaign=follow_nudge');
  });
});

/** A small stand-in for the Supabase client: canned rows per table, inserts recorded. */
function fakeSb({ users, tables = {}, failLog = false }) {
  const inserts = [];
  const from = (name) => {
    const q = {
      select: () => q, eq: () => q, neq: () => q, not: () => q, gte: () => q, lte: () => q, gt: () => q, in: () => q, order: () => q,
      limit: () => q,
      insert: async (row) => { if (failLog) return { error: { message: 'down' } }; inserts.push({ table: name, row }); return { error: null }; },
      then: (resolve) => resolve({ data: tables[name] || [], error: null }),
    };
    return q;
  };
  return {
    inserts, from,
    auth: { admin: {
      listUsers: async () => ({ data: { users }, error: null }),
      generateLink: async ({ email }) => ({ data: { properties: { action_link: `https://x.supabase.co/verify?e=${email}` } }, error: null }),
    } },
  };
}

describe('a run', () => {
  const users = [user('unconfirmed', { created: 30, confirmed: false }), user('noteams', { created: 48 }), user('fan', { created: 900 })];
  const tables = { user_teams: [{ user_id: 'fan', team_slug: 'chiefs' }], picks: [{ id: 'p1', payload }], profiles: [], email_send_log: [] };

  it('sends each due email once and logs it', async () => {
    const sb = fakeSb({ users, tables });
    const mail = [];
    const out = await runEmailJourney({ now: new Date(NOW), sb, send: async (m) => { mail.push(m); } });
    expect(out).toMatchObject({ ok: true, due: { confirm: 1, nudge: 1, pick: 1 }, sent: { confirm: 1, nudge: 1, pick: 1 }, failed: 0 });
    expect(mail.map((m) => m.to)).toEqual(['unconfirmed@example.com', 'noteams@example.com', 'fan@example.com']);
    expect(sb.inserts.map((i) => i.row.digest_type)).toEqual(['confirm_reminder', 'follow_nudge', 'team_pick']);
    expect(sb.inserts[2].row.metadata).toEqual({ picks: ['p1'] });
  });

  it('counts and sends nothing on a dry run', async () => {
    const sb = fakeSb({ users, tables });
    const mail = [];
    const out = await runEmailJourney({ now: new Date(NOW), sb, dry: true, send: async (m) => { mail.push(m); } });
    expect(out.due).toEqual({ confirm: 1, nudge: 1, pick: 1 });
    expect(mail).toEqual([]);
    expect(sb.inserts).toEqual([]);
  });

  it('sends nothing when it cannot write the log, so nobody is mailed twice', async () => {
    const sb = fakeSb({ users, tables, failLog: true });
    const mail = [];
    const out = await runEmailJourney({ now: new Date(NOW), sb, send: async (m) => { mail.push(m); } });
    expect(mail).toEqual([]);
    expect(out.ok).toBe(false);
  });

  it('has a ceiling per run', () => { expect(MAX_PER_RUN).toBeLessThanOrEqual(50); });
});
