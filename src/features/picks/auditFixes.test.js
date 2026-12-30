/**
 * The Dec 26, 2026 audit's fixes that live outside one engine's own test
 * file: what is saved with every call, the NBA holds, the wind re-check,
 * and the calibration job's closing-line gate and shadow tests.
 */
import { describe, it, expect } from 'vitest';
import { measureOf, moveToward, gapToward, foldOpens, openFor, anchorLine } from './measure.js';
import { buildSignalScorecard, buildShadowTests, SIGNALS, CLV_MIN_PICKS } from './signals.js';
import { buildReportCard } from './reportCard.js';
import { windCheck, windAtLock } from '../nfl/picks/v2/windCheck.js';
import { leadersOf, keyPlayersOut, injuryText } from '../nba/picks/v2/injuryGuard.js';
import { projectSeasonTotal, leagueAverage } from '../nba/picks/v2/seasonTotal.js';
import { buildNbaPicksV2, NBA_DEFAULT_CONFIG, TOTAL_GAP_MAX } from '../nba/picks/v2/buildNbaPicksV2.js';
import { maximusPicks } from '../nba/picks/pickSummary.js';

describe('what is saved with every call', () => {
  it('measures a move and a gap toward the side picked', () => {
    expect(moveToward({ kind: 'total', side: 'under', open: 224.5, now: 222.5 })).toBe(2);
    expect(moveToward({ kind: 'total', side: 'over', open: 224.5, now: 222.5 })).toBe(-2);
    // The home line going from -3 to -4.5 is a move toward the home side.
    expect(moveToward({ kind: 'runline', side: 'home', open: -3, now: -4.5 })).toBe(1.5);
    expect(moveToward({ kind: 'runline', side: 'away', open: -3, now: -4.5 })).toBe(-1.5);
    expect(moveToward({ kind: 'total', side: 'over', open: null, now: 220 })).toBeNull();
    // Projection: home by 8 against a line of home -3 is 5 points toward the home side.
    expect(gapToward({ kind: 'runline', side: 'home', proj: 8, line: -3 })).toBe(5);
    expect(gapToward({ kind: 'runline', side: 'away', proj: 8, line: -3 })).toBe(-5);
    expect(gapToward({ kind: 'total', side: 'under', proj: 210, line: 221.5 })).toBe(11.5);
  });

  it('flags a pick the market has moved a point against, and leaves out what it does not know', () => {
    expect(measureOf({ kind: 'total', side: 'over', proj: 230, line: 222.5, open: 224.5, extra: { alt: 226.04, inj: null, sharpBook: false } }))
      .toEqual({ proj: 230, line: 222.5, gap: 7.5, open: 224.5, move: -2, against: true, alt: 226 });
    expect(measureOf({ kind: 'total', side: 'over', line: 222.5, open: 222 })).toEqual({ line: 222.5, open: 222, move: 0.5 });
    expect(measureOf({ kind: 'moneyline', side: 'home' })).toEqual({});
  });

  it('keeps the first number seen for a game and drops games long over', () => {
    const now = Date.parse('2026-12-27T18:00:00Z');
    const stored = { old: { spreadHome: -2, total: 210, startTime: '2026-12-15T00:00:00Z' }, a: { spreadHome: -3, startTime: '2026-12-28T00:00:00Z' } };
    const { map, added } = foldOpens(stored, [
      { gameId: 'a', startTime: '2026-12-28T00:00:00Z', spreadHome: -4.5, total: 221.5 },
      { gameId: 'b', startTime: '2026-12-28T01:00:00Z', spreadHome: 1.5, total: 230 },
      { gameId: 'live', startTime: '2026-12-27T17:00:00Z', spreadHome: 1.5, total: 230 },
      { gameId: 'none', startTime: '2026-12-28T01:00:00Z' },
    ], now);
    expect(map.old).toBeUndefined();
    expect(map.a).toMatchObject({ spreadHome: -3, total: 221.5 });
    expect(map.b).toMatchObject({ spreadHome: 1.5, total: 230 });
    expect(map.live).toBeUndefined();
    expect(map.none).toBeUndefined();
    expect(added).toBe(2);
    expect(openFor(map, 'a', 'runline')).toBe(-3);
    expect(openFor(map, 'a', 'total')).toBe(221.5);
    expect(openFor(map, 'zzz', 'total')).toBeNull();
    expect(foldOpens(map, [{ gameId: 'a', startTime: '2026-12-28T00:00:00Z', spreadHome: -6, total: 219 }], now).added).toBe(0);
  });

  it('weights the market-leading books up in the anchor, and has none without one', () => {
    const books = [{ key: 'fanduel', line: -6.5 }, { key: 'draftkings', line: -6.5 }, { key: 'betrivers', line: -6.5 }, { key: 'caesars', line: -6.5 }];
    expect(anchorLine(books)).toBeNull();
    expect(anchorLine([...books, { key: 'circasports', line: -8 }, { key: 'pinnacle', line: -8 }])).toBe(-8);
    expect(anchorLine([...books, { key: 'circasports', line: -8 }])).toBe(-6.5);
  });
});

describe('the wind re-check on a locked NFL under', () => {
  const payload = { outcome: { driver: 'wind', wind: 14 } };
  it('says so when the forecast has dropped under the bar, and never touches another kind of pick', () => {
    const c = windCheck({ payload, environment: { indoor: false, wind: 6 } });
    expect(c).toMatchObject({ atLock: 14, now: 6, faded: true });
    expect(c.note).toMatch(/^Forecast update: the wind is now 6 mph, down from 14 mph when this pick locked/);
    expect(windCheck({ payload, environment: { indoor: false, wind: 13 } })).toMatchObject({ faded: false, note: null });
    expect(windCheck({ payload: { outcome: { driver: 'ratings' } }, environment: { indoor: false, wind: 2 } })).toBeNull();
    expect(windCheck({ payload, environment: { indoor: true, wind: 2 } })).toBeNull();
    expect(windCheck({ payload, environment: { indoor: false, wind: null } })).toBeNull();
  });
  it('reads the wind out of an older pick\'s wording', () => {
    expect(windAtLock({ why: 'Under 41.5 in a 17 mph wind at kickoff.' })).toBe(17);
    expect(windAtLock({ why: 'no number here' })).toBeNull();
  });
});

describe('the NBA injury guard', () => {
  const comp = { leaders: [
    { name: 'pointsPerGame', abbreviation: 'PTS', leaders: [{ displayValue: '31.2', athlete: { id: '1', displayName: 'Luka Dončić' } }] },
    { name: 'assistsPerGame', abbreviation: 'AST', leaders: [{ displayValue: '8.9', athlete: { id: '1', displayName: 'Luka Dončić' } }] },
    { name: 'reboundsPerGame', abbreviation: 'REB', leaders: [{ displayValue: '11.0', athlete: { id: '2', displayName: 'Deandre Ayton' } }] },
  ] };
  const now = Date.parse('2026-12-27T18:00:00Z');
  it('lists each leader once', () => {
    expect(leadersOf(comp).map((l) => l.name)).toEqual(['Luka Dončić', 'Deandre Ayton']);
    expect(leadersOf({})).toEqual([]);
  });
  it('counts a leader who is in doubt, by name, accents or not', () => {
    const out = keyPlayersOut(leadersOf(comp), [
      { name: 'Luka Doncic', status: 'questionable', statusLabel: 'Questionable' },
      { name: 'Bench Guy', status: 'out', statusLabel: 'Out' },
    ], { now });
    expect(out).toEqual([{ name: 'Luka Dončić', status: 'questionable', statusLabel: 'Questionable' }]);
    expect(injuryText(out)).toBe('Luka Dončić (questionable)');
  });
  it('does not count a leader who has been out for more than a week, or is on injured reserve', () => {
    const leaders = leadersOf(comp);
    expect(keyPlayersOut(leaders, [{ name: 'Deandre Ayton', status: 'out', updatedAt: '2026-12-10T00:00:00Z' }], { now })).toEqual([]);
    expect(keyPlayersOut(leaders, [{ name: 'Deandre Ayton', status: 'out', updatedAt: '2026-12-26T00:00:00Z' }], { now })).toHaveLength(1);
    expect(keyPlayersOut(leaders, [{ name: 'Deandre Ayton', status: 'ir' }], { now })).toEqual([]);
  });
});

describe('the NBA season-scoring total', () => {
  it('adds each team\'s offence and the other\'s defence to the league average, shrunk early', () => {
    const league = 114;
    const strong = { pf: 120, pa: 110, games: 30 };
    const avg = { pf: 114, pa: 114, games: 30 };
    // 228 + (6 + 0 + 0 - 4) * 30/40
    expect(projectSeasonTotal({ home: strong, away: avg, league })).toBe(229.5);
    expect(projectSeasonTotal({ home: { ...strong, games: 3 }, away: avg, league })).toBeNull();
    expect(projectSeasonTotal({ home: { pointDiff: 3, games: 30 }, away: avg, league })).toBeNull();
    expect(leagueAverage({ a: strong, b: { pf: 108, pa: 112, games: 30 } })).toBe(114);
    expect(leagueAverage({})).toBeNull();
  });
});

describe('the NBA holds (v3.3.0)', () => {
  const NBA = [['uta', 'lal'], ['okc', 'ind'], ['bkn', 'min'], ['mil', 'tor'], ['por', 'phi']];
  const lines = [[-13.5, { away: 550, home: -800 }], [6, { away: -224, home: 185 }], [-9.5, { away: 340, home: -440 }], [-4.5, { away: 160, home: -190 }], [-2.5, { away: 120, home: -142 }]];
  const slate = (gap) => NBA.map(([away, home], i) => ({
    gameId: `g-${i}`, startTime: new Date(Date.now() + (i + 2) * 3600 * 1000).toISOString(), status: 'upcoming',
    gameState: { isLive: false, isFinal: false },
    teams: { away: { slug: away, name: away.toUpperCase(), abbrev: away.toUpperCase() }, home: { slug: home, name: home.toUpperCase(), abbrev: home.toUpperCase() } },
    market: { moneyline: lines[i][1], pregameSpread: lines[i][0], pregameTotal: 224.5 },
    model: { confidence: 0.7, fairTotal: 224.5 + gap, fairTotalSource: 'team_recent_v1' },
    signals: { importanceScore: 60, watchabilityScore: 50, marketDislocationScore: 55 },
  }));
  const totals = (r) => r.fullSlatePicks.filter((p) => p.market.type === 'total');
  const recTotals = (r) => maximusPicks(r).filter((p) => p.market.type === 'total');

  it('holds a total 10 or more points off the market as a tagged lean', () => {
    expect(TOTAL_GAP_MAX).toBe(10);
    const near = buildNbaPicksV2({ games: slate(9), config: NBA_DEFAULT_CONFIG });
    const wide = buildNbaPicksV2({ games: slate(11), config: NBA_DEFAULT_CONFIG });
    expect(recTotals(near).length).toBeGreaterThan(0);
    expect(recTotals(wide)).toHaveLength(0);
    const held = totals(wide).filter((p) => p.lowSignalReason === 'gap_too_wide');
    expect(held.length).toBeGreaterThan(0);
    for (const p of held) {
      expect(p.pickRole).toBe('tracking');
      expect(p.betScore.components.signal).toBe('nba_total_wide_gap');
      expect(p.modelProb).toBe(0.5);
      expect(p.outcome.note).toMatch(/10 or more points from the market/);
      expect(p.pick.topSignals.join(' ')).toMatch(/Tracked and graded/);
    }
    expect(wide.meta.outcome?.wideGapHolds ?? held.length).toBe(held.length);
  });

  it('holds a recommended total when a leading player is in doubt, and says who', () => {
    const base = buildNbaPicksV2({ games: slate(9), config: NBA_DEFAULT_CONFIG });
    const was = recTotals(base)[0];
    const keyOut = { home: [{ name: 'Star Player', status: 'questionable', statusLabel: 'Questionable' }] };
    const r = buildNbaPicksV2({ games: slate(9), config: NBA_DEFAULT_CONFIG, gameContext: { [was.gameId]: { keyOut } } });
    const now = totals(r).find((p) => p.gameId === was.gameId);
    expect(now.pickRole).toBe('tracking');
    expect(now.lowSignalReason).toBe('injury_watch');
    expect(now.betScore.components.signal).toBe('nba_injury_hold');
    expect(now.outcome.note).toMatch(/Star Player \(questionable\) is on the injury report/);
    expect(now.betScore.components.measure.inj).toBe(1);
    // The other recommended totals are untouched.
    expect(recTotals(r)).toHaveLength(recTotals(base).length - 1);
  });

  it('holds the rest spot when the rested road team is missing a leader, not when the home team is', () => {
    const rest = { homePlayedYesterday: true, awayPlayedYesterday: false };
    const cfg = { ...NBA_DEFAULT_CONFIG, outcome: { liveTotals: false } };
    const star = [{ name: 'Road Star', status: 'out', statusLabel: 'Out' }];
    const home = buildNbaPicksV2({ games: slate(9), config: cfg, gameContext: { 'g-3': { rest, keyOut: { home: star } } } });
    // v3.4.0: the rest spot is a lean either way; the tag still says which kind.
    expect(home.heroPicks).toHaveLength(0);
    expect(home.fullSlatePicks.find((p) => p.gameId === 'g-3' && p.market.type === 'runline')).toMatchObject({ signal: 'nba_rest_spot', lowSignalReason: 'no_strong_signal' });
    const away = buildNbaPicksV2({ games: slate(9), config: cfg, gameContext: { 'g-3': { rest, keyOut: { away: star } } } });
    expect(away.heroPicks).toHaveLength(0);
    const sp = away.fullSlatePicks.find((p) => p.gameId === 'g-3' && p.market.type === 'runline');
    expect(sp).toMatchObject({ lowSignalReason: 'injury_watch', pickRole: 'tracking' });
    expect(sp.betScore.components.signal).toBe('nba_injury_hold');
  });

  it('saves the projection, gap, opening line and the season total on every spread and total', () => {
    const ctx = Object.fromEntries(NBA.map((_, i) => [`g-${i}`, { open: { total: 227.5, runline: lines[i][0] - 1 }, seasonTotal: 221.3 }]));
    const r = buildNbaPicksV2({ games: slate(9), config: NBA_DEFAULT_CONFIG, gameContext: ctx });
    for (const p of totals(r)) {
      const m = p.betScore.components.measure;
      expect(m).toMatchObject({ proj: 233.5, line: 224.5, open: 227.5, alt: 221.3 });
      // Every total here is an over at 224.5 that opened at 227.5: the market moved three points against it.
      expect(m.gap).toBe(p.selection.side === 'over' ? 9 : -9);
      expect(m.move).toBe(p.selection.side === 'over' ? -3 : 3);
      expect(m.against === true).toBe(p.selection.side === 'over');
    }
    for (const p of r.fullSlatePicks.filter((x) => x.market.type === 'runline')) {
      expect(p.betScore.components.measure).toMatchObject({ open: expect.any(Number), line: expect.any(Number) });
    }
  });
});

describe('the calibration job', () => {
  let n = 0;
  const row = (over = {}) => {
    n += 1;
    return {
      sport: 'nba', tier: 'tier2', market_type: 'total', selection_side: 'over', model_version: 'nba-picks-v3.3.0',
      slate_date: '2026-12-28', start_time: `2026-12-28T00:${String(n % 60).padStart(2, '0')}:${String(Math.floor(n / 60) % 60).padStart(2, '0')}Z`, game_id: `q${n}`,
      bet_score_components: {}, status: 'won', units: 0.91, clv_points: null, locked_at: '2026-12-27T20:00:00Z', created_at: '2026-12-27T20:00:00Z',
      ...over,
    };
  };
  const many = (count, over) => Array.from({ length: count }, () => row(over));

  it('puts a winning signal on probation when its recent picks lose to the closing line', () => {
    const winning = [...many(18, { clv_points: -0.5 }), ...many(12, { status: 'lost', units: -1, clv_points: -0.5 })];
    const s = buildSignalScorecard(winning).signals.nba_total_tier2;
    expect(s.last).toMatchObject({ n: 30, won: 18, lost: 12, clv: { points: -0.5, picks: 30 } });
    expect(s.probation).toBe(true);
    expect(s.probationWhy).toBe('closing_line');
  });

  it('needs enough closing lines to judge, and leaves a signal that beats the close alone', () => {
    const few = [...many(CLV_MIN_PICKS - 1, { clv_points: -2 }), ...many(31 - CLV_MIN_PICKS, {})];
    expect(buildSignalScorecard(few).signals.nba_total_tier2.probation).toBe(false);
    const good = many(30, { clv_points: 0.4 });
    expect(buildSignalScorecard(good).signals.nba_total_tier2).toMatchObject({ probation: false, probationWhy: null });
    const cold = [...many(14, {}), ...many(16, { status: 'lost', units: -1 })];
    expect(buildSignalScorecard(cold).signals.nba_total_tier2).toMatchObject({ probation: true, probationWhy: 'record' });
  });

  it('grades a hold apart from the picks, never benches it, and keeps it off the public card', () => {
    const rows = [
      ...many(60, { tier: 'tracking', status: 'lost', units: -1, bet_score_components: { signal: 'nba_total_wide_gap' } }),
      ...many(5, { tier: 'tier2' }),
    ];
    const card = buildSignalScorecard(rows);
    expect(SIGNALS.nba_total_wide_gap.held).toBe(true);
    expect(card.signals.nba_total_wide_gap).toMatchObject({ record: { won: 0, lost: 60 }, probation: false, held: true });
    expect(card.signals.nba_total_tier2.record).toMatchObject({ won: 5, lost: 0 });
    const pub = buildReportCard(rows, { signals: card.signals });
    const keys = JSON.stringify(pub);
    expect(keys).not.toMatch(/nba_total_wide_gap|nba_injury_hold/);
  });

  it('reports each shadow test as the picks it would have dropped against the rest', () => {
    const m = (measure, over = {}) => row({ bet_score_components: { measure }, ...over });
    const tests = buildShadowTests([
      m({ move: -1.5, against: true }, { status: 'lost', units: -1 }),
      m({ move: -1, against: true }),
      m({ move: 0.5 }), m({ move: 0 }), m({ move: 2 }, { status: 'lost', units: -1 }),
      m({ move: -3, against: true }, { tier: 'tracking' }), // a lean: not a pick the rule would drop
      m({}, {}), // no opening line
      m({ move: 0, sharpBook: true, anchorEdge: -0.5 }, { sport: 'ncaam', status: 'lost', units: -1 }),
      m({ move: 0, anchorEdge: 1.5 }, { sport: 'ncaam' }),
      m({ line: 224.5, alt: 228 }, { selection_side: 'over' }),
      m({ line: 224.5, alt: 220 }, { selection_side: 'over', status: 'lost', units: -1, tier: 'tracking' }),
      row({ status: 'push', bet_score_components: { measure: { move: -2, against: true } } }),
    ]);
    expect(tests.moved_against.nba).toMatchObject({ flagged: { won: 1, lost: 1 }, rest: { won: 2, lost: 1 } });
    expect(tests.moved_against.nba.flagged.winRate).toBe(0.5);
    expect(tests.sharp_book.ncaam).toMatchObject({ flagged: { won: 0, lost: 1 }, rest: { won: 1, lost: 0 } });
    expect(tests.anchor.ncaam).toMatchObject({ flagged: { won: 0, lost: 1 }, rest: { won: 1, lost: 0 } });
    expect(tests.season_total.nba).toMatchObject({ picks_agree: { won: 1, lost: 0 }, leans_disagree: { won: 0, lost: 1 } });
    expect(buildSignalScorecard([]).tests).toEqual({});
  });

  it('grades college winner calls apart when our ratings disagreed or made the call', () => {
    const ml = (winModel, over = {}) => row({ sport: 'ncaam', tier: 'tracking', market_type: 'moneyline', selection_side: 'home', bet_score_components: { winModel }, ...over });
    const tests = buildShadowTests([
      ml({ p: 0.71 }), ml({ p: 0.64 }, { status: 'lost', units: -1 }),
      ml({ p: 0.44, disagrees: true }), ml({ p: 0.47, disagrees: true }, { status: 'lost', units: -1 }),
      ml({ p: 0.66, called: true }),
      row({ sport: 'ncaam', tier: 'tracking', market_type: 'moneyline' }), // saved before the win model: not counted
    ]);
    expect(tests.model_disagrees.ncaam).toMatchObject({ rest: { won: 1, lost: 1 }, flagged: { won: 1, lost: 1 }, no_line: { won: 1, lost: 0 } });
  });
});
