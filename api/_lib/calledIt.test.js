import { describe, it, expect, vi } from 'vitest';
import { gradeByKey, calledItPlan, gradeAtLine, lineFromLabel, runCalledIt, LOG_TYPE } from './calledIt.js';
import { getSubject, renderHTML, renderText, tallyText, scoreText } from '../../src/emails/templates/calledIt.js';
import { calledItLine } from '../../src/features/slip/slipFormat.js';
import { resolvePreferences } from './emailDefaults.js';

const NOW = Date.parse('2026-12-14T17:00:00Z');
const matchup = (away, home) => ({ matchup: { awayTeam: { slug: away.toLowerCase(), name: away, shortName: away }, homeTeam: { slug: home.toLowerCase(), name: home, shortName: home } } });
const row = (id, sport, pick_key, line_value, extra = {}) => ({ id, sport, pick_key, line_value, price_american: -110, book: 'FanDuel', created_at: '2026-12-13T08:00:00Z', ...extra });
const picks = [
  // NBA rows carry no payload: teams come from the slug columns.
  row('p1', 'nba', 'g1-total-over', 223.5, { away_team_slug: 'tor', home_team_slug: 'okc', book: 'Consensus (10 books)' }),
  row('p1b', 'nba', 'g1-total-over', 224.5, { away_team_slug: 'tor', home_team_slug: 'okc', created_at: '2026-12-13T06:00:00Z' }),
  row('p2', 'nfl', 'g2-total-under', 36, { payload: matchup('ATL', 'CLE') }),
  row('p3', 'ncaam', 'ncaam-g3-runline-home', '-22.5', { payload: matchup('UTA', 'ARK') }),
  row('p4', 'nba', 'g4-total-under', 210, { away_team_slug: 'lac', home_team_slug: 'sas' }),
  row('p5', 'nba', 'g5-moneyline-home', null, { away_team_slug: 'bos', home_team_slug: 'bkn' }),
];
const results = [
  { pick_id: 'p1', status: 'won', final_away_score: 120, final_home_score: 118, settled_at: '2026-12-14T08:30:00Z' },
  { pick_id: 'p1b', status: 'lost', final_away_score: 120, final_home_score: 118, settled_at: '2026-12-14T08:30:00Z' },
  { pick_id: 'p5', status: 'won', final_away_score: 99, final_home_score: 104, settled_at: '2026-12-14T08:30:00Z' },
  { pick_id: 'p2', status: 'lost', final_away_score: 24, final_home_score: 20, settled_at: '2026-12-14T09:30:00Z' },
  { pick_id: 'p3', status: 'won', final_away_score: 60, final_home_score: 90, settled_at: '2026-12-14T10:30:00Z' },
  { pick_id: 'p4', status: 'pending', settled_at: null },
];
const view = (user_id, sport, pick_key, selection_label, recommended = true) => ({ user_id, sport, pick_key, selection_label, recommended, first_viewed_at: '2026-12-13T15:00:00Z' });
const views = [
  view('u1', 'nba', 'g1-total-over', 'Over 223.5'),
  view('u1', 'nfl', 'g2-total-under', 'Under 36'),
  view('u1', 'ncaam', 'ncaam-g3-runline-home', 'Arkansas -22.5'),
  view('u1', 'nba', 'g4-total-under', 'Under 210'),
  view('u2', 'nfl', 'g2-total-under', 'Under 36'),
  view('u3', 'nba', 'g1-total-over', 'Over 221.5'),
  view('u7', 'nba', 'g1-total-over', 'Over 238.5'),
  view('u8', 'ncaam', 'ncaam-g3-runline-home', 'Arkansas -31'),
  view('u5', 'nba', 'g1-total-over', 'Over 224.5'),
  view('u6', 'nba', 'g5-moneyline-home', 'Nets to win'),
  view('u4', 'nba', 'g1-total-over', 'Over 223.5', false),
];

describe('gradeByKey', () => {
  const graded = gradeByKey(picks, results);
  it('keeps every graded version of a pick, newest first, in any sport', () => {
    expect(graded.get('nba:g1-total-over').map((g) => [g.line, g.status])).toEqual([[223.5, 'won'], [224.5, 'lost']]);
    expect(graded.get('nfl:g2-total-under')[0].status).toBe('lost');
    expect(graded.get('ncaam:ncaam-g3-runline-home')[0]).toMatchObject({ status: 'won', line: -22.5 });
  });
  it('names teams from the payload, or from the slug columns when a sport saves none', () => {
    expect(graded.get('nba:g1-total-over')[0]).toMatchObject({ away: { short: 'TOR' }, home: { short: 'OKC' }, score: { away: 120, home: 118 } });
    expect(graded.get('nfl:g2-total-under')[0].away.name).toBe('ATL');
  });
  it('leaves an ungraded pick out', () => {
    expect(graded.has('nba:g4-total-under')).toBe(false);
  });
  it('reads the line a reader saw from the label', () => {
    expect(lineFromLabel('Over 223.5')).toBe(223.5);
    expect(lineFromLabel('Arkansas -22.5')).toBe(-22.5);
    expect(lineFromLabel('49ers +3')).toBe(3);
    expect(lineFromLabel('Louisiana Tech PK')).toBe(0);
    expect(lineFromLabel('Celtics to win')).toBeNull();
  });
});

describe('gradeAtLine', () => {
  it('grades totals and spreads from the final score at the viewed number', () => {
    expect(gradeAtLine('Under 220.5', '401-total-under', { away: 100, home: 117 })).toBe('won');
    expect(gradeAtLine('Over 223', '401-total-over', { away: 113, home: 113 })).toBe('won');
    expect(gradeAtLine('Over 226', '401-total-over', { away: 113, home: 113 })).toBe('push');
    expect(gradeAtLine('MIA -8', '401-spread-away', { away: 110, home: 101 })).toBe('won');
    expect(gradeAtLine('MIA -8', '401-spread-away', { away: 108, home: 101 })).toBe('lost');
    expect(gradeAtLine('Belmont +1.5', 'ncaam-401-runline-home', { away: 70, home: 69 })).toBe('won');
    expect(gradeAtLine('Oregon State PK', 'ncaam-401-runline-home', { away: 70, home: 70 })).toBe('push');
  });
  it('gives up when the call or the score cannot be read', () => {
    expect(gradeAtLine('Nets to win', '401-moneyline-home', { away: 1, home: 2 })).toBeNull();
    expect(gradeAtLine('Over 220', '401-total-over', null)).toBeNull();
  });
});

describe('calledItPlan', () => {
  const graded = gradeByKey(picks, results);
  it('tells a person about the winners they viewed, across sports, with an honest tally', () => {
    const plan = calledItPlan(views, graded, { now: NOW });
    expect([...plan.keys()]).toEqual(['u1', 'u3', 'u6']);
    expect(plan.get('u6').hits[0]).toMatchObject({ label: 'Nets to win', home: { short: 'BKN' } });
    const u1 = plan.get('u1');
    expect(u1.hits.map((h) => h.key)).toEqual(['nba:g1-total-over', 'ncaam:ncaam-g3-runline-home']);
    expect(u1.tally).toEqual({ won: 2, lost: 1, push: 0 });
    expect(u1.hits[0]).toMatchObject({ label: 'Over 223.5', sport: 'nba', score: { away: 120, home: 118 } });
  });
  it('grades a line that was never saved against the final score', () => {
    const plan = calledItPlan(views, graded, { now: NOW });
    // Over 221.5 was never saved; the game went 120-118 (238), so it won at the number u3 saw.
    expect(plan.get('u3').hits[0]).toMatchObject({ label: 'Over 221.5', price: null, book: null, score: { away: 120, home: 118 } });
    // Over 238.5 lost at 238, and Arkansas -31 lost by winning 90-60: no alert.
    expect(plan.has('u7')).toBe(false);
    expect(plan.has('u8')).toBe(false);
  });
  it('says nothing to someone whose only viewed pick lost or saw a lean', () => {
    const plan = calledItPlan(views, graded, { now: NOW });
    expect(plan.has('u2')).toBe(false);
    expect(plan.has('u4')).toBe(false);
    // u5 saw the earlier 224.5, which lost: no alert, even though 223.5 won.
    expect(plan.has('u5')).toBe(false);
  });
  it('never announces the same pick to the same person twice', () => {
    const alerted = new Set(['u1|nba:g1-total-over']);
    expect(calledItPlan(views, graded, { alerted, now: NOW }).get('u1').hits.map((h) => h.key)).toEqual(['ncaam:ncaam-g3-runline-home']);
    alerted.add('u1|ncaam:ncaam-g3-runline-home');
    expect(calledItPlan(views, graded, { alerted, now: NOW }).has('u1')).toBe(false);
  });
  it('ignores results that are no longer fresh', () => {
    expect(calledItPlan(views, graded, { now: NOW + 72 * 3_600_000 }).size).toBe(0);
  });
});

describe('called-it email', () => {
  const graded = gradeByKey(picks, results);
  const { hits, tally } = calledItPlan(views, graded, { now: NOW }).get('u1');
  const args = { hits, more: 0, tally, userId: 'u1', unsubscribeUrl: 'https://maximussports.ai/api/email/unsubscribe?u=u1&e=called_it&s=x' };
  it('names the winners and reports the losses too', () => {
    expect(getSubject(args)).toBe('Called it: Over 223.5 hit, and 1 more you looked at');
    expect(getSubject({ hits: [hits[0]] })).toBe('Called it: Over 223.5 hit');
    const html = renderHTML(args);
    for (const t of ['Over 223.5', 'Arkansas -22.5', 'Final: TOR 120, OKC 118', 'You looked at 3 picks that have been graded: 2 won and 1 lost.', 'Unsubscribe', 'utm_campaign=called_it']) expect(html).toContain(t);
    expect(html).not.toContain('Under 36');
    expect(renderText(args)).toContain('WON: Over 223.5 (NBA, TOR at OKC)');
  });
  it('words the tally and score plainly', () => {
    expect(tallyText({ won: 1 })).toBeNull();
    expect(tallyText({ won: 2, lost: 1, push: 1 })).toBe('You looked at 4 picks that have been graded: 2 won, 1 lost and 1 pushed.');
    expect(scoreText({ away: { short: 'A' }, home: { short: 'B' } })).toBeNull();
  });
  it('has a one-line in-app version', () => {
    expect(calledItLine({ hits: [{ label: 'Over 223.5' }], more: 0 })).toBe('Over 223.5 hit. You looked at it before the game.');
    expect(calledItLine({ hits: [{ label: 'Over 223.5' }, { label: 'x' }], more: 1 })).toBe('Over 223.5 hit, plus 2 more you looked at.');
    expect(calledItLine({ hits: [] })).toBeNull();
  });
});

describe('preference', () => {
  it('follows the daily brief choice until the person chooses', () => {
    expect(resolvePreferences(null).called_it).toBe(true);
    expect(resolvePreferences({ global_briefing: false }).called_it).toBe(false);
    expect(resolvePreferences({ global_briefing: false, called_it: true }).called_it).toBe(true);
  });
});

function fakeDb(tables, writes) {
  const q = (name) => {
    const b = {
      select: () => b, eq: () => b, gte: () => b, in: () => b, limit: () => b, order: () => b,
      insert: (row) => { writes.push([name, row]); return Promise.resolve({ error: null }); },
      then: (ok) => ok({ data: tables[name] || [], error: null }),
    };
    return b;
  };
  return { from: q, auth: { admin: { listUsers: async () => ({ data: { users: tables.users }, error: null }) } } };
}

describe('runCalledIt', () => {
  const tables = {
    pick_views: views.filter((v) => v.recommended && v.user_id === 'u1'), picks, pick_results: results.filter((r) => r.status !== 'pending'), email_send_log: [],
    profiles: [{ id: 'u1', preferences: {} }],
    users: [{ id: 'u1', email: 'fan@example.com', email_confirmed_at: '2026-12-01T00:00:00Z' }],
  };
  it('a dry run counts who is due and writes nothing', async () => {
    const writes = []; const send = vi.fn();
    const out = await runCalledIt({ now: new Date(NOW), dry: true, sb: fakeDb(tables, writes), send });
    expect(out).toMatchObject({ dry: true, due: 1, hits: 2, emailed: 0, notified: 0 });
    expect(writes).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });
  it('a live run logs first, then adds the in-app alert and sends one email', async () => {
    const writes = []; const send = vi.fn().mockResolvedValue({ id: 'x' });
    const out = await runCalledIt({ now: new Date(NOW), sb: fakeDb(tables, writes), send });
    expect(out).toMatchObject({ ok: true, due: 1, emailed: 1, notified: 1, failed: 0 });
    expect(writes.map((w) => w[0])).toEqual(['email_send_log', 'notifications']);
    expect(writes[0][1]).toMatchObject({ digest_type: LOG_TYPE, user_id: 'u1', metadata: { picks: ['nba:g1-total-over', 'ncaam:ncaam-g3-runline-home'], emailed: true } });
    expect(writes[1][1]).toMatchObject({ user_id: 'u1', type: 'called_it' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'fan@example.com', subject: 'Called it: Over 223.5 hit, and 1 more you looked at' });
  });
  it('someone who turned the email off still gets the in-app alert, and no email', async () => {
    const writes = []; const send = vi.fn();
    const t = { ...tables, profiles: [{ id: 'u1', preferences: { called_it: false } }] };
    const out = await runCalledIt({ now: new Date(NOW), sb: fakeDb(t, writes), send });
    expect(out).toMatchObject({ emailed: 0, notified: 1 });
    expect(send).not.toHaveBeenCalled();
  });
});
