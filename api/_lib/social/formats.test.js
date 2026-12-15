import { describe, expect, it } from 'vitest';
import { findVoiceIssues } from '../../../src/features/contentStudio/voice.js';
import { FORMAT_KEYS, pickXSlides, rotationTheme, splitThread } from '../../../src/features/social/calledItStyle.js';
import { X_RESPONSIBLE } from './calledIt.js';
import { EXPLAINERS, EXPLAINER_KEYS, buildExplainerCaption, buildExplainerDeck, buildExplainerThread, nextExplainer } from './explainers.js';
import { buildTeaseCaption, buildTeaseDeck, buildTeaseXText, chooseTease, gradeLive, gradeSlate, slateCouldBeFinal, winUnits } from './formats.js';
import { formatNeeds, nightSlate } from './job.js';
import { formatOfCampaign, summarizeScorecard } from './scorecard.js';
import { xLength } from './x.js';

const NOW = new Date('2026-12-10T22:00:00Z'); // 2 PM Pacific
const pick = (over = {}) => ({
  id: 'p1', sport: 'nba', slate_date: '2026-12-10', game_id: '401', tier: 'tier1', market_type: 'total',
  selection_side: 'over', line_value: 218.5, price_american: -108, away_team_slug: 'was', home_team_slug: 'nyk',
  start_time: '2026-12-11T00:30:00Z', bet_score: 80, model_prob: 0.561, implied_prob: 0.519, status: 'pending',
  locked_at: '2026-12-10T17:05:00Z', top_signals: ['consensus of 7 books'],
  rationale: { teams: { away: { name: 'Wizards', abbrev: 'WAS' }, home: { name: 'Knicks', abbrev: 'NYK' } } },
  payload: { fair: { priceAmerican: -128 } }, ...over,
});

describe('chooseTease', () => {
  it('takes the Top Play over a higher-scored tier 2 pick', () => {
    const got = chooseTease([pick({ id: 'a', tier: 'tier2', bet_score: 99 }), pick({ id: 'b' })], NOW);
    expect(got.id).toBe('b');
  });
  it('never teases a lean, a started game, a graded pick or one without a win chance', () => {
    expect(chooseTease([pick({ tier: 'tier3' })], NOW)).toBeNull();
    expect(chooseTease([pick({ start_time: '2026-12-10T22:10:00Z' })], NOW)).toBeNull();
    expect(chooseTease([pick({ status: 'won' })], NOW)).toBeNull();
    expect(chooseTease([pick({ model_prob: null })], NOW)).toBeNull();
  });
});

describe('tease deck and texts', () => {
  const deck = buildTeaseDeck({ sport: 'nba', slateDate: '2026-12-10', pick: pick(), now: NOW });
  it('names the game and the market', () => {
    expect(deck.kind).toBe('tease');
    expect(deck.away.name).toBe('Wizards');
    expect(deck.marketWord).toBe('total');
    expect(deck.edgePts).toBe(4.2);
    expect(deck.books).toBe(7);
    expect(deck.when).toBe('Tonight');
  });
  it('skips when there is no recommended pick', () => {
    expect(buildTeaseDeck({ sport: 'nba', slateDate: '2026-12-10', pick: null }).skip).toBe('no_recommended_pick');
  });
  it('spells out our call and its conviction on Instagram and X', () => {
    for (const text of [buildTeaseCaption(deck), buildTeaseXText(deck)]) {
      expect(text).toContain('Over 218.5');
      expect(text).toContain('Top Play');
      expect(findVoiceIssues(text)).toEqual([]);
    }
  });
  it('gives our call on both markets, a lean labelled as a lean', () => {
    const lean = pick({ id: 'p9', tier: 'tier3', market_type: 'runline', selection_side: 'away', line_value: 1.5, model_prob: 0.535, implied_prob: 0.524 });
    const d = buildTeaseDeck({ sport: 'nba', slateDate: '2026-12-10', pick: pick(), gamePicks: [pick(), lean], now: NOW });
    expect(d.call).toBe('Over 218.5');
    expect(d.calls.map((c) => [c.marketName, c.call, c.label])).toEqual([['Spread', 'Wizards +1.5', 'Lean'], ['Over/under', 'Over 218.5', 'Top Play']]);
    expect(d.calls[1].teased).toBe(true);
    expect(buildTeaseCaption(d)).toContain('Spread: Wizards +1.5 · Lean');
    expect(buildTeaseXText(d)).toContain('Spread: Wizards +1.5 · Lean');
  });
  it('says "no call" for a market we pass on', () => {
    expect(deck.calls[0]).toMatchObject({ marketName: 'Spread', call: null });
    expect(buildTeaseCaption(deck)).toContain('Spread: no call');
  });
  it('fits X, carries a tagged link and the help line', () => {
    const x = buildTeaseXText(deck);
    expect(xLength(x)).toBeLessThanOrEqual(280);
    expect(x).toContain('utm_campaign=tease_nba_20261210');
    expect(x).toContain(X_RESPONSIBLE);
  });
  it('has the help line in the Instagram caption', () => {
    expect(buildTeaseCaption(deck)).toMatch(/1-800-GAMBLER/);
  });
  it('follows the content plan: call first, win chance vs the price, locked time and price, no "fair value"', () => {
    const c = buildTeaseCaption(deck);
    expect(c.split('\n')[0]).toMatch(/^🎯 Over 218\.5: /);
    expect(c).toMatch(/Our win chance: \d+\.\d%/);
    expect(c).toMatch(/implies: \d+\.\d%/);
    expect(c).toMatch(/Locked at .* PT at -108/);
    expect(c).not.toMatch(/fair (value|price)|edge|We got/i);
    expect((c.match(/\? 👇/g) || []).length).toBe(1);
    expect(c.trim().split('\n').at(-1).split(' ').filter((t) => t.startsWith('#')).length).toBeLessThanOrEqual(5);
    const x = buildTeaseXText(deck);
    expect(x.split('\n')[0]).toMatch(/^🎯 Over 218\.5/);
    expect(x).not.toMatch(/fair (value|price)/i);
  });
});

describe('same-night grading', () => {
  const final = { completed: true, awayScore: 115, homeScore: 112 };
  it('grades totals, spreads and moneylines from the final', () => {
    expect(gradeLive(pick(), final).status).toBe('won');
    expect(gradeLive(pick({ selection_side: 'under' }), final).status).toBe('lost');
    expect(gradeLive(pick({ line_value: 227 }), final).status).toBe('push');
    expect(gradeLive(pick({ market_type: 'runline', selection_side: 'home', line_value: 3.5 }), final).status).toBe('won');
    expect(gradeLive(pick({ market_type: 'runline', selection_side: 'home', line_value: -3.5 }), final).status).toBe('lost');
    expect(gradeLive(pick({ market_type: 'moneyline', selection_side: 'away', line_value: null }), final).status).toBe('won');
  });
  it('leaves a pick alone until the game is final', () => {
    expect(gradeLive(pick(), { completed: false, awayScore: 50, homeScore: 40 }).status).toBe('pending');
    expect(gradeLive(pick(), undefined).status).toBe('pending');
  });
  it('pays the price on a win and costs one unit on a loss', () => {
    expect(winUnits(-110)).toBe(0.91);
    expect(winUnits(150)).toBe(1.5);
    expect(gradeLive(pick({ selection_side: 'under' }), final).units).toBe(-1);
  });
  it('counts the games still being played', () => {
    const teams = new Map([['401', { final }]]);
    const out = gradeSlate([pick(), pick({ id: 'p2', game_id: '402' })], teams);
    expect(out.waiting).toBe(1);
    expect(out.picks[0].status).toBe('won');
  });
  it('only looks for finals once the last game has had time to end', () => {
    expect(slateCouldBeFinal([pick()], new Date('2026-12-11T02:00:00Z'))).toBe(false);
    expect(slateCouldBeFinal([pick()], new Date('2026-12-11T03:00:00Z'))).toBe(true);
    expect(slateCouldBeFinal([], NOW)).toBe(false);
  });
});

describe('explainers', () => {
  it.each(EXPLAINER_KEYS)('%s: every thread post fits X and passes the voice check', (topic) => {
    const deck = buildExplainerDeck({ topic, slateDate: '2026-12-10', now: NOW });
    const parts = splitThread(buildExplainerThread(deck));
    expect(parts.length).toBeGreaterThanOrEqual(3);
    for (const p of parts) {
      expect(xLength(p)).toBeLessThanOrEqual(280);
      expect(findVoiceIssues(p)).toEqual([]);
    }
    expect(parts.at(-1)).toContain(`utm_campaign=explainer_${topic}`);
    const caption = buildExplainerCaption(deck);
    expect(findVoiceIssues(caption)).toEqual([]);
    expect(caption).toMatch(/1-800-GAMBLER/);
    expect(caption).not.toMatch(/AI picks/i);
    // The engines pick the most likely outcome since Dec 2026: no explainer may say a pick needs to beat fair value.
    expect(`${caption}\n${parts.join('\n')}`).not.toMatch(/beats? (the )?fair (value|price)/i);
  });
  it('maps the retired fair-price topic to how we pick', () => {
    expect(buildExplainerDeck({ topic: 'fair_price', slateDate: '2026-12-10', now: NOW }).topic).toBe('how_we_pick');
  });
  it('rotates through every topic', () => {
    const seen = new Set();
    let last = null;
    for (let i = 0; i < EXPLAINER_KEYS.length; i++) { last = nextExplainer(last); seen.add(last); }
    expect(seen.size).toBe(EXPLAINER_KEYS.length);
    expect(EXPLAINERS[nextExplainer('nope')]).toBeTruthy();
  });
});

describe('formatNeeds', () => {
  const on = { time_zone: 'America/Los_Angeles', formats: { tease: { nba: { enabled: true, hour: 14, minute: 0 } }, night: { nba: { enabled: true } }, explainer: { enabled: true, weekday: 4, hour: 11, minute: 0 } } };
  it('is empty when every automation is off', () => {
    expect(formatNeeds({ now: NOW, settings: { formats: {} }, made: new Set() })).toEqual([]);
  });
  it('lines up the tease in its slot, once', () => {
    const got = formatNeeds({ now: NOW, settings: on, made: new Set() });
    expect(got.map((n) => n.kind)).toEqual(['tease']);
    expect(got[0].slateDate).toBe('2026-12-10');
    expect(formatNeeds({ now: NOW, settings: on, made: new Set(['tease|nba|2026-12-10']) })).toEqual([]);
    expect(formatNeeds({ now: new Date('2026-12-10T23:30:00Z'), settings: on, made: new Set() })).toEqual([]);
  });
  it('looks for the night result in the evening and after midnight, for the same slate', () => {
    const late = new Date('2026-12-11T09:00:00Z'); // 1 AM Pacific
    expect(nightSlate(late, 'America/Los_Angeles')).toBe('2026-12-10');
    expect(formatNeeds({ now: late, settings: on, made: new Set() })).toEqual([expect.objectContaining({ kind: 'night', sport: 'nba', slateDate: '2026-12-10' })]);
  });
  it('makes Beat the Close once a week, for the 7 slates ending yesterday', () => {
    const tue10 = new Date('2026-12-15T18:05:00Z'); // Tue 10:05 AM PT
    const b = { time_zone: 'America/Los_Angeles', formats: { beat_close: { enabled: true, weekday: 2, hour: 10, minute: 0 } } };
    expect(formatNeeds({ now: tue10, settings: b, made: new Set() })).toEqual([expect.objectContaining({ kind: 'beat_close', slateDate: '2026-12-14' })]);
    expect(formatNeeds({ now: tue10, settings: b, made: new Set(['beat_close||2026-12-14']) })).toEqual([]);
    expect(formatNeeds({ now: new Date('2026-12-16T18:05:00Z'), settings: b, made: new Set() })).toEqual([]);
  });
  it('makes the explainer on its weekday only', () => {
    const thu11 = new Date('2026-12-10T19:00:00Z');
    expect(formatNeeds({ now: thu11, settings: on, made: new Set() }).map((n) => n.kind)).toEqual(['explainer']);
    expect(formatNeeds({ now: thu11, settings: { ...on, formats: { ...on.formats, explainer: { ...on.formats.explainer, weekday: 3 } } }, made: new Set() })).toEqual([]);
  });
});

describe('scorecard', () => {
  it('sorts campaigns into formats', () => {
    expect(formatOfCampaign('called_it_nba_20261208')).toBe('called_it');
    expect(formatOfCampaign('tease_nba_20261210')).toBe('tease');
    expect(formatOfCampaign('night_ncaam_20261210')).toBe('night');
    expect(formatOfCampaign('explainer_units')).toBe('explainer');
    expect(formatOfCampaign('x_profile')).toBe('profile');
    expect(formatOfCampaign('max_heat_5_wk13')).toBe('other');
  });
  it('adds up visitors and sign-ups per format and source', () => {
    const rows = [
      { source: 'x', campaign: 'tease_nba_20261209', visitors: 4, emails: 1, signups: 1 },
      { source: 'x', campaign: 'tease_nba_20261210', visitors: 6, emails: 0, signups: 0 },
      { source: 'instagram', campaign: 'home', visitors: 9, emails: 3, signups: 2 },
    ];
    const out = summarizeScorecard(rows, {});
    const tease = out.find((r) => r.format === 'tease' && r.source === 'x');
    expect(tease).toMatchObject({ visitors: 10, emails: 1, signups: 1, campaigns: 2 });
    expect(out.find((r) => r.format === 'profile')).toMatchObject({ visitors: 9, signups: 2 });
  });
});

describe('shared style helpers', () => {
  it('sends at most four slides to X, cover first', () => {
    expect(pickXSlides(['cover', 'calls', 'why', 'cta'])).toEqual(['cover', 'calls', 'why', 'cta']);
    const got = pickXSlides(['cover', 'list1', 'list2', 'spotlight1', 'spotlight2', 'teams', 'cta']);
    expect(got.length).toBe(4);
    expect(got[0]).toBe('cover');
    expect(pickXSlides(['cover', 'why', 'cta'])).toEqual(['cover', 'why', 'cta']);
  });
  it('keeps every format on one of the two grid grounds', () => {
    const themes = FORMAT_KEYS.map((k, i) => rotationTheme('nba', '2026-12-10', [0, 1, 3, 2][i]));
    for (const t of themes) expect(['midnight', 'paper']).toContain(t);
  });
});
