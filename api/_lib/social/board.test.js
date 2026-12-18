import { describe, expect, it } from 'vitest';
import { MAX_BOARD, MAX_PER_SPORT, boardProof, buildBoardCaption, buildBoardDeck, buildBoardXText, chooseBoard } from './board.js';
import { buildAllDeck, buildCaption, buildXText, textProblems } from './calledIt.js';
import { formatNeeds, lineupNeeds } from './job.js';
import { slidesFor } from './formatSlides.js';
import { xLength } from './x.js';

const NOW = new Date('2026-12-18T18:00:00Z'); // 10 AM Pacific
const pick = (o) => ({
  id: o.id, sport: o.sport ?? 'nba', slate_date: '2026-12-18', game_id: o.game ?? o.id, tier: o.tier ?? 'tier2', market_type: o.market ?? 'total',
  selection_side: o.side ?? 'over', line_value: o.line ?? 220.5, price_american: -110, away_team_slug: 'lal', home_team_slug: 'bos',
  start_time: o.start ?? '2026-12-19T01:00:00Z', bet_score: o.score ?? 0.6, model_prob: o.prob ?? 0.53, implied_prob: null, status: o.status ?? 'pending',
  locked_at: '2026-12-18T13:00:00Z', top_signals: o.signals ?? ['Our projection is 214 points.', 'Price -110, the consensus of 5 books.', 'The model does not adjust for injuries.'],
});

describe('chooseBoard', () => {
  it('ranks Top Plays first, then by win chance, one pick a game', () => {
    const picks = [
      pick({ id: 'a', prob: 0.56 }),
      pick({ id: 'b', tier: 'tier1', prob: 0.54 }),
      pick({ id: 'c', game: 'a', market: 'runline', prob: 0.52 }),
      pick({ id: 'd', prob: 0.55 }),
    ];
    expect(chooseBoard(picks, '2026-12-18', NOW).map((p) => p.id)).toEqual(['b', 'a', 'd']);
  });

  it('leaves out started games, games about to start, other days and graded picks', () => {
    const picks = [
      pick({ id: 'started', start: '2026-12-18T17:00:00Z' }),
      pick({ id: 'soon', start: '2026-12-18T18:30:00Z' }),
      pick({ id: 'tomorrow', start: '2026-12-20T01:00:00Z' }),
      pick({ id: 'graded', status: 'won' }),
      pick({ id: 'ok' }),
      // An NBA pick made the day before for tonight's game still counts: the start time decides.
      { ...pick({ id: 'early' }), slate_date: '2026-12-17' },
    ];
    expect(chooseBoard(picks, '2026-12-18', NOW).map((p) => p.id).sort()).toEqual(['early', 'ok']);
  });

  it('caps one sport when two are playing, and fills empty places from what is left', () => {
    const nba = Array.from({ length: 6 }, (_, i) => pick({ id: `n${i}`, prob: 0.6 - i * 0.001 }));
    const two = chooseBoard([...nba, pick({ id: 'c1', sport: 'ncaam', prob: 0.51 }), pick({ id: 'c2', sport: 'ncaam', prob: 0.5 })], '2026-12-18', NOW);
    expect(two).toHaveLength(MAX_BOARD);
    expect(two.filter((p) => p.sport === 'nba')).toHaveLength(MAX_PER_SPORT);
    const one = chooseBoard([...nba, pick({ id: 'c1', sport: 'ncaam', prob: 0.51 })], '2026-12-18', NOW);
    expect(one.filter((p) => p.sport === 'nba')).toHaveLength(4);
    expect(chooseBoard(nba, '2026-12-18', NOW)).toHaveLength(MAX_BOARD);
  });
});

describe('the Top 5 deck and its text', () => {
  const chosen = chooseBoard([
    pick({ id: 'a', tier: 'tier1', side: 'under', line: 228.5, prob: 0.54 }),
    pick({ id: 'b', sport: 'ncaam', market: 'runline', side: 'home', line: -7, prob: 0.567 }),
    pick({ id: 'c', prob: 0.531 }),
    pick({ id: 'd', prob: 0.53 }),
  ], '2026-12-18', NOW);
  const proof = { record: '48-40-1', units: 2.7, label: 'recommended picks', span: 'last 7 days' };
  const deck = buildBoardDeck({ date: '2026-12-18', picks: chosen, proof, now: NOW });

  it('is named for its size and leads with the top play', () => {
    expect(deck.name).toBe('Top 4');
    expect(deck.top.call).toBe('Under 228.5');
    expect(deck.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(deck.sports).toEqual(['nba', 'ncaam']);
    // The price line and the injury note stay on the site.
    expect(deck.top.reasons).toEqual(['Our projection is 214 points.']);
  });

  it('skips a board that is too thin', () => {
    expect(buildBoardDeck({ date: '2026-12-18', picks: chosen.slice(0, 2) }).skip).toBe('board_too_thin');
    expect(buildBoardDeck({ date: '2026-12-18', picks: [] }).skip).toBe('no_recommended_pick');
  });

  it('writes a caption with the call first, one CTA, one question and five tags at most', () => {
    const caption = buildBoardCaption(deck);
    expect(caption.split('\n')[0]).toMatch(/^🎯 Under 228\.5 \(.+ at .+\) leads today's Top 4\.$/);
    expect(caption).toContain('Follow for tomorrow\'s board.');
    expect(caption.match(/👇/g)).toHaveLength(1);
    expect(caption.split('\n').pop().split(' ').length).toBeLessThanOrEqual(5);
    expect(caption).toContain('1-800-GAMBLER');
    expect(caption).not.toMatch(/lock of|guarantee|can't lose|MLB/i);
    expect(textProblems(caption, buildBoardXText(deck))).toEqual([]);
  });

  it('keeps the X post short, with a tagged link and the help line', () => {
    const x = buildBoardXText(deck);
    expect(xLength(x)).toBeLessThanOrEqual(250);
    expect(x).toContain('utm_campaign=board_20261218');
    expect(x).toContain('1-800-GAMBLER');
  });

  it('draws four slides', () => {
    const slides = slidesFor({ ...deck, style: { theme: 'paper' } }, { logos: {}, proof: {} }, { field: 'court' });
    expect(slides.map((s) => s.name)).toEqual(['cover', 'board', 'top', 'cta']);
    expect(slides[0].html).toContain('Under 228.5');
  });
});

describe('boardProof', () => {
  const g = (tier, status, n) => Array.from({ length: n }, () => ({ tier, status, units: status === 'won' ? 0.91 : -1 }));
  it('shows Top Plays when they are winning, else every recommended pick, else nothing', () => {
    expect(boardProof([...g('tier1', 'won', 5), ...g('tier1', 'lost', 2)])).toMatchObject({ record: '5-2', label: 'Top Plays' });
    expect(boardProof([...g('tier1', 'won', 1), ...g('tier1', 'lost', 3), ...g('tier2', 'won', 12), ...g('tier2', 'lost', 4)])).toMatchObject({ record: '13-7', label: 'recommended picks' });
    expect(boardProof([...g('tier2', 'won', 3), ...g('tier2', 'lost', 6)])).toBeNull();
  });
});

describe('the merged recap', () => {
  const graded = (sport, id, market, status, extra = {}) => ({
    id, sport, slate_date: '2026-12-16', game_id: id, tier: 'tier2', market_type: market, selection_side: market === 'total' ? 'over' : 'home', line_value: market === 'total' ? 220 : -3,
    price_american: -110, away_team_slug: 'aaa', home_team_slug: 'bbb', start_time: '2026-12-17T01:00:00Z', bet_score: 0.6, status, awayScore: 100, homeScore: status === 'won' ? 130 : 90, units: status === 'won' ? 0.91 : -1, ...extra,
  });
  const nba = [1, 2, 3, 4].map((i) => graded('nba', `n${i}`, 'total', 'won')).concat(graded('nba', 'n5', 'total', 'lost'));
  const cbb = [1, 2, 3].map((i) => graded('ncaam', `c${i}`, 'runline', 'won')).concat(graded('ncaam', 'c4', 'runline', 'lost'), graded('ncaam', 'c5', 'runline', 'lost'));
  const nflLosing = [1, 2].map((i) => graded('nfl', `f${i}`, 'runline', 'lost'));

  it('merges the leagues with a winning market and leaves the rest out', () => {
    const deck = buildAllDeck({ slateDate: '2026-12-16', picksBySport: { nba, ncaam: cbb, nfl: nflLosing }, days: 3 });
    expect(deck.sport).toBe('all');
    expect(deck.sports).toEqual(['nba', 'ncaam']);
    expect(deck.hero.label).toMatch(/NBA/);
    expect(deck.rows).toHaveLength(10);
    expect(deck.misses).toBe(3);
    expect(deck.stats.slice(0, 2).map((s) => s.sport)).toEqual(['nba', 'ncaam']);
    const caption = buildCaption(deck);
    expect(caption.split('\n')[0]).toMatch(/^\S+ 4-1 on .*NBA.*\(\+2\.6u\), Dec 14–16\.$/);
    expect(caption).toContain('on slide 2');
    expect(caption.split('\n').pop().split(' ').length).toBeLessThanOrEqual(5);
    expect(xLength(buildXText(deck))).toBeLessThanOrEqual(250);
    expect(buildXText(deck)).toContain('utm_campaign=called_it_all_20261216_3d');
  });

  it('waits while any league is still being graded, and skips when none won', () => {
    const pending = [1, 2, 3].map((i) => graded('ncaam', `p${i}`, 'runline', 'pending'));
    expect(buildAllDeck({ slateDate: '2026-12-16', picksBySport: { nba, ncaam: pending }, days: 1 }).skip).toBe('not_graded_yet');
    expect(buildAllDeck({ slateDate: '2026-12-16', picksBySport: { nfl: nflLosing }, days: 1 }).skip).toBe('no_winning_market');
    expect(buildAllDeck({ slateDate: '2026-12-16', picksBySport: {}, days: 1 }).skip).toBe('no_picks');
  });
});

describe('the job', () => {
  const settings = (o = {}) => ({
    time_zone: 'America/Los_Angeles',
    daily: { nba: { enabled: true, hour: 5, minute: 0, weekdays: [1, 4] }, ncaam: { enabled: true, hour: 6, minute: 0, weekdays: [1, 4] }, nfl: { enabled: false }, all: { enabled: false, hour: 6, minute: 0, weekdays: [1, 4], days: 'auto' }, ...o.daily },
    formats: { board: { enabled: true, hour: 10, minute: 0 }, ...o.formats },
  });

  it('draws one merged recap instead of one per sport while it is on', () => {
    const thursday = new Date('2026-12-17T12:00:00Z'); // 4 AM Pacific
    expect(lineupNeeds({ now: thursday, settings: settings(), made: new Set() }).map((n) => n.sport)).toEqual(['nba', 'ncaam', 'nfl']);
    const merged = lineupNeeds({ now: thursday, settings: settings({ daily: { all: { enabled: true, hour: 6, minute: 0, weekdays: [1, 4], days: 'auto' } } }), made: new Set() });
    expect(merged.map((n) => n.sport)).toEqual(['all']);
    expect(merged[0]).toMatchObject({ slateDate: '2026-12-16', days: 3, schedule: true });
    // Off days draw nothing.
    expect(lineupNeeds({ now: new Date('2026-12-18T12:00:00Z'), settings: settings({ daily: { all: { enabled: true, weekdays: [1, 4] } } }), made: new Set() })).toEqual([]);
  });

  it('lines up the Top 5 once a day inside its slot', () => {
    const at = (iso) => formatNeeds({ now: new Date(iso), settings: settings(), made: new Set() }).filter((n) => n.kind === 'board');
    expect(at('2026-12-18T17:40:00Z')).toEqual([]);
    expect(at('2026-12-18T17:55:00Z')).toMatchObject([{ kind: 'board', slateDate: '2026-12-18' }]);
    expect(at('2026-12-18T19:05:00Z')).toEqual([]);
    expect(formatNeeds({ now: new Date('2026-12-18T17:55:00Z'), settings: settings(), made: new Set(['board||2026-12-18']) })).toEqual([]);
    expect(formatNeeds({ now: new Date('2026-12-18T17:55:00Z'), settings: settings({ formats: { board: { enabled: false } } }), made: new Set() })).toEqual([]);
  });
});
