import { describe, it, expect } from 'vitest';
import { buildDailyBrief, closingProof } from './model.js';
import { input } from './fixture.nov23.js';
import { getSubject, renderHTML, renderText } from '../templates/theDailyBrief.js';

describe('the Daily Brief, Monday 23 November 2026', () => {
  const brief = buildDailyBrief(input);

  it('leads with football: last night first, then tonight', () => {
    expect(brief.headline).toBe('49ers 35, Vikings 10. Bengals at Commanders tonight.');
    expect(brief.subject).toMatch(/^The Daily Brief: 49ers 35, Vikings 10/);
    expect(brief.nfl.yesterday).toBeTruthy();
    expect(brief.nfl.today.games).toHaveLength(1);
  });

  it('reports our calls as they were graded, wins and losses alike', () => {
    expect(brief.dek).toContain('recommended picks went 1-1');
    expect(brief.dek).toContain('leans went 15-16');
    const html = renderHTML({ dailyBrief: brief });
    expect(html).toContain('Under 49');
    expect(html).toContain('Under 40.5');
    expect(html).toMatch(/Lost by 0\.5 points: the hook/);
  });

  it('never says we had the 49ers: our side leans on that game were Minnesota', () => {
    const text = renderText({ dailyBrief: brief });
    expect(text).toMatch(/MIN \+3\.5.*lost/i);
    expect(text).toMatch(/Under 46\.5.*won/i);
  });

  it('puts the NBA second', () => {
    const html = renderHTML({ dailyBrief: brief });
    expect(html.indexOf('Tonight in the NFL')).toBeGreaterThan(-1);
    expect(html.indexOf('>NBA<')).toBeGreaterThan(html.indexOf('Tonight in the NFL'));
    expect(brief.nba.tonight.pickCount).toBe(5);
  });

  it('carries none of the old template\'s out-of-season copy', () => {
    const html = renderHTML({ dailyBrief: brief });
    expect(html).not.toMatch(/playoff race|playoff intensity|scorecard activates|broad MLB coverage/i);
  });
});

describe('the Daily Brief when sources are missing', () => {
  it('is marked empty with nothing to report, so the send is skipped', () => {
    const brief = buildDailyBrief({ now: input.now });
    expect(brief.empty).toBe(true);
    expect(getSubject({})).toBe('The Daily Brief');
  });

  it('still builds with the NBA alone', () => {
    const brief = buildDailyBrief({ now: input.now, nba: input.nba });
    expect(brief.empty).toBe(false);
    expect(brief.nfl).toBeNull();
    expect(renderHTML({ dailyBrief: brief })).toContain('>NBA<');
  });
});

describe('college basketball in the Daily Brief', () => {
  const now = new Date('2026-12-09T14:00:00Z'); // 9 AM ET
  const pick = (o) => ({ awayAbbrev: 'Siena', homeAbbrev: 'Albany', pickRole: 'hero', price: -110, book: 'DraftKings', ...o });
  const scorecard = {
    slates: [
      { date: '2026-12-09', picks: [
        pick({ label: 'Siena +3.5', status: 'pending', startTime: '2026-12-10T00:00:00Z', conviction: 60, why: 'Price beats the fair line by 2 points.' }),
        pick({ label: 'Iona -2', status: 'pending', startTime: '2026-12-10T01:00:00Z', conviction: 80 }),
        pick({ label: 'Lean only', pickRole: 'tracking', status: 'pending', startTime: '2026-12-10T01:00:00Z' }),
      ] },
      { date: '2026-12-08', picks: [
        pick({ label: 'Duke -4', status: 'won', finalScore: 'Kansas 70, Duke 80' }),
        pick({ label: 'Under 140', status: 'lost' }),
        pick({ label: 'A lean', pickRole: 'tracking', status: 'won' }),
      ] },
    ],
  };
  const brief = buildDailyBrief({ now, ncaam: { scorecard } });

  it('grades last night and lists tonight’s strongest picks first', () => {
    expect(brief.empty).toBe(false);
    expect(brief.ncaam.lastNight.picks).toMatchObject({ won: 1, lost: 1 });
    expect(brief.ncaam.lastNight.results[0]).toMatchObject({ label: 'Duke -4', final: 'Kansas 70, Duke 80', price: '-110' });
    expect(brief.ncaam.tonight.picks.map((p) => p.label)).toEqual(['Iona -2', 'Siena +3.5']);
    expect(brief.ncaam.tonight.pickCount).toBe(2);
    expect(brief.dek).toMatch(/In college basketball, 2 picks tonight after a 1-1 night/);
  });

  it('renders the section in the HTML and the text', () => {
    const html = renderHTML({ dailyBrief: brief });
    expect(html).toContain('Iona -2');
    expect(html).toContain('/ncaam/insights');
    expect(renderText({ dailyBrief: brief })).toMatch(/COLLEGE BASKETBALL/);
  });

  it('is left out when the scorecard failed', () => {
    expect(buildDailyBrief({ now, ncaam: { scorecard: { _error: 'x' } } }).ncaam).toBeNull();
  });
});

describe('the Pro band leads with last night’s closing-line proof', () => {
  const now = new Date('2026-12-09T14:00:00Z');
  const p = (o) => ({ pickRole: 'hero', market: 'runline', status: 'won', ...o });
  const scorecard = { slates: [{ date: '2026-12-08', picks: [
    p({ label: 'Siena +3.5', closingLine: 2, clvPoints: 1.5 }),
    p({ label: 'Under 141.5', market: 'total', closingLine: 139, clvPoints: 2.5 }),
    p({ label: 'Iona -2', closingLine: -3, clvPoints: -1 }),
    p({ label: 'A lean', pickRole: 'tracking', closingLine: 1, clvPoints: 3 }),
  ] }] };

  it('counts recommended picks that beat the close, with the biggest as the example', () => {
    const proof = closingProof({ scorecards: [null, scorecard], now });
    expect(proof).toEqual({ beat: 2, of: 3, example: { label: 'Under 141.5', close: 'Under 139' } });
  });

  it('puts it in the band for free readers only, and drops the old question count', () => {
    const brief = buildDailyBrief({ now, ncaam: { scorecard: { ...scorecard, slates: [...scorecard.slates, { date: '2026-12-09', picks: [] }] } } });
    const html = renderHTML({ dailyBrief: brief });
    expect(html).toMatch(/>2 of 3<[\s\S]*of last night’s recommended picks beat the closing line\./);
    expect(html).toContain('Under 141.5 was locked; it closed at Under 139.');
    expect(html).toContain('prices every pick at your sportsbook');
    expect(html).not.toMatch(/150 Ask Maximus questions/);
    expect(renderHTML({ dailyBrief: brief, isPro: true })).not.toContain('beat the closing line');
    expect(renderText({ dailyBrief: brief })).toContain('2 of last night’s 3 picks beat the closing line.');
  });

  it('says nothing when too few picks have a closing line or none beat it', () => {
    expect(closingProof({ scorecards: [{ slates: [{ date: '2026-12-08', picks: [p({ label: 'X +1', clvPoints: 1, closingLine: 0 })] }] }], now })).toBeNull();
    expect(closingProof({ scorecards: [{ slates: [{ date: '2026-12-08', picks: [p({ clvPoints: -1 }), p({ clvPoints: 0 })] }] }], now })).toBeNull();
  });
});

describe('the dark layout (Dec 2026)', () => {
  const brief = buildDailyBrief(input);

  it('declares itself dark and uses logos drawn for dark backgrounds', () => {
    const html = renderHTML({ dailyBrief: brief });
    expect(html).toContain('<meta name="color-scheme" content="dark" />');
    expect(html).toContain('bgcolor="#040a1a"');
    expect(html).toContain('teamlogos/nfl/500-dark/cin.png');
    expect(html).not.toContain('logo-navy.png');
    expect(html).not.toMatch(/undefined|NaN|\[object/);
  });

  it('shows last night’s NBA finals when no pick was graded', () => {
    const nba = { ...brief.nba, lastNight: { ...brief.nba.lastNight, picks: [], record: { won: 0, lost: 0, push: 0 } }, tonight: { picks: [], pickCount: 0 } };
    const html = renderHTML({ dailyBrief: { ...brief, nba } });
    expect(html).toContain('Last night’s finals');
    expect(html).toContain('IND 118');
  });

  it('asks a reader who follows no team to follow one after the picks, not before', () => {
    const html = renderHTML({ dailyBrief: brief });
    expect(html.indexOf('Follow your team')).toBeGreaterThan(html.indexOf('Tonight in the NFL'));
    expect(html.indexOf('Follow your team')).toBeGreaterThan(html.indexOf('>NBA<'));
  });
});
