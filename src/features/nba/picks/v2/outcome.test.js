/**
 * Engine 3.1.0: picks chosen and ranked by calibrated win chance (outcome.js),
 * plus the recommended totals the conviction layer picks (34-17 live).
 */

import { describe, it, expect } from 'vitest';
import { buildNbaPicksV2, NBA_DEFAULT_CONFIG, NBA_MODEL_VERSION } from './buildNbaPicksV2.js';
import {
  CALIBRATION, PROB_BARS, restFor, spreadOutcome, winnerOutcome, shrunkProbability, tierForProb, convictionFromProb, leanScore,
} from './outcome.js';
import { nbaPickSummary, maximusPicks } from '../pickSummary.js';

const NBA = [['uta', 'lal'], ['okc', 'ind'], ['bkn', 'min'], ['mil', 'tor'], ['por', 'phi']];

function mkGame(i, { homeLine, ml, total = 224.5, start }) {
  const [away, home] = NBA[i];
  return {
    gameId: `g-${i}`,
    startTime: start || new Date(Date.now() + (i + 2) * 3600 * 1000).toISOString(),
    status: 'upcoming',
    gameState: { isLive: false, isFinal: false },
    teams: {
      away: { slug: away, name: away.toUpperCase(), abbrev: away.toUpperCase() },
      home: { slug: home, name: home.toUpperCase(), abbrev: home.toUpperCase() },
    },
    market: { moneyline: ml, pregameSpread: homeLine, pregameTotal: total },
    model: { confidence: 0.7, fairTotal: total + 9, fairTotalSource: 'team_recent_v1' },
    signals: { importanceScore: 60, watchabilityScore: 50, marketDislocationScore: 55 },
  };
}

const SLATE = [
  mkGame(0, { homeLine: -13.5, ml: { away: +550, home: -800 } }),
  mkGame(1, { homeLine: +6, ml: { away: -224, home: +185 } }),
  mkGame(2, { homeLine: -9.5, ml: { away: +340, home: -440 } }),
  mkGame(3, { homeLine: -4.5, ml: { away: +160, home: -190 } }),
  mkGame(4, { homeLine: -2.5, ml: { away: +120, home: -142 } }),
];
const REST_SPOT = { homePlayedYesterday: true, awayPlayedYesterday: false };
// The 3.0.0 behaviour alone: no live-record totals.
const REST_ONLY = { ...NBA_DEFAULT_CONFIG, outcome: { liveTotals: false } };

describe('nba outcome', () => {
  it('is engine 3.4.0', () => {
    expect(NBA_MODEL_VERSION).toBe('nba-picks-v3.5.0');
  });

  it('backs the rested road team against a home team on the second night, at its shrunk record', () => {
    const o = spreadOutcome(REST_SPOT);
    expect(o.side).toBe('away');
    expect(o.prob).toBeCloseTo(shrunkProbability(CALIBRATION.restSpot), 3);
    // v3.4.0: against true closing lines the spot is 805-764, which no longer reaches a tier.
    expect(CALIBRATION.restSpot).toEqual({ won: 805, lost: 764 });
    expect(o.prob).toBeLessThan(PROB_BARS.tier3);
    expect(o.strong).toBe(false);
    expect(spreadOutcome({ homePlayedYesterday: true, awayPlayedYesterday: true })).toBeNull();
    expect(spreadOutcome({ homePlayedYesterday: false, awayPlayedYesterday: true })).toBeNull();
    expect(spreadOutcome(null)).toBeNull();
  });

  it('reads who played yesterday on the Eastern calendar', () => {
    const game = { startTime: '2026-12-10T00:30:00Z', teams: { home: { slug: 'lal' }, away: { slug: 'uta' } } }; // Dec 9, 7:30 PM ET
    const past = [
      { startTime: '2026-12-09T03:00:00Z', teams: { home: { slug: 'lal' }, away: { slug: 'den' } } }, // Dec 8, 10 PM ET
      { startTime: '2026-12-08T00:00:00Z', teams: { home: { slug: 'uta' }, away: { slug: 'sac' } } }, // Dec 7
    ];
    expect(restFor(game, past)).toEqual({ homePlayedYesterday: true, awayPlayedYesterday: false });
  });

  it('calls the favourite as the most likely winner', () => {
    expect(winnerOutcome(0.7)).toEqual({ side: 'home', prob: 0.7 });
    expect(winnerOutcome(0.3)).toEqual({ side: 'away', prob: 0.7 });
  });

  it('keeps every lean under every recommended pick', () => {
    expect(Math.round(leanScore(0.6) * 100)).toBeLessThanOrEqual(49);
    expect(Math.round(convictionFromProb(PROB_BARS.tier3) * 100)).toBeGreaterThanOrEqual(65);
    expect(tierForProb(0.52)).toBeNull();
  });
});

describe('buildNbaPicksV2 with the outcome stage', () => {
  it('recommends nothing on a slate with no tested spot, and keeps a call on every market', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: REST_ONLY });
    expect(r.heroPicks).toHaveLength(0);
    expect(maximusPicks(r)).toHaveLength(0);
    expect(r.fullSlatePicks.filter((p) => p.market.type === 'runline')).toHaveLength(5);
    expect(r.fullSlatePicks.filter((p) => p.market.type === 'total')).toHaveLength(5);
    for (const p of r.fullSlatePicks.filter((x) => x.market.type !== 'moneyline')) {
      expect(p.modelProb).toBe(0.5);
      expect(p.conviction.score).toBeLessThan(50);
      expect(p.tier).toBe('tracking');
    }
  });

  it('calls the favourite on every moneyline, never as a pick', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: REST_ONLY });
    const ml = r.fullSlatePicks.filter((p) => p.market.type === 'moneyline');
    expect(ml).toHaveLength(5);
    expect(ml.find((p) => p.gameId === 'g-0').selection.side).toBe('home');
    expect(ml.find((p) => p.gameId === 'g-1').selection.side).toBe('away');
    for (const p of ml) {
      expect(p.pickRole).toBe('tracking');
      expect(p.lowSignalReason).toBe('winner_only');
      expect(p.modelProb).toBeGreaterThan(0.5);
      expect(nbaPickSummary(p)).toMatch(/^Most likely winner/);
    }
  });

  it('takes the rested road team as a lean, whichever side the old engine took', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: REST_ONLY, gameContext: { 'g-3': { rest: REST_SPOT } } });
    expect(r.heroPicks).toHaveLength(0);
    const p = r.fullSlatePicks.find((x) => x.gameId === 'g-3' && x.market.type === 'runline');
    expect(p.selection.side).toBe('away');
    expect(p.market.line).toBe(4.5);
    expect(p).toMatchObject({ tier: 'tracking', pickRole: 'tracking', lowSignalReason: 'no_strong_signal', signal: 'nba_rest_spot' });
    expect(p.modelProb).toBeCloseTo(shrunkProbability(CALIBRATION.restSpot), 3);
    expect(p.rationale.bullets.join(' ')).toMatch(/805-764 \(51\.3%\)/);
    expect(nbaPickSummary(p)).toMatch(/played last night/);
    // Still one spread call on the game.
    expect(r.fullSlatePicks.filter((x) => x.gameId === 'g-3' && x.market.type === 'runline')).toHaveLength(1);
  });

  it('recommends the totals the conviction layer ranks tier 1 or 2, at their live record', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG });
    const recTotals = maximusPicks(r).filter((p) => p.market.type === 'total');
    expect(recTotals.length).toBeGreaterThan(0);
    for (const p of recTotals) {
      expect(['tier1', 'tier2']).toContain(p.tier);
      expect(p.outcome.driver).toBe('live_totals');
      expect(p.modelProb).toBeCloseTo(shrunkProbability(CALIBRATION.liveTotals[p.tier]), 3);
      expect(p.outcome.note).toMatch(/this season, graded live/);
    }
    // Still exactly one total per game; the rest stay leans.
    expect(r.fullSlatePicks.filter((p) => p.market.type === 'total')).toHaveLength(5);
    for (const p of r.fullSlatePicks.filter((x) => x.market.type === 'total' && !recTotals.some((h) => h.id === x.id))) {
      expect(p.tier).toBe('tracking');
    }
    // Spreads are still leans without the rest spot.
    expect(maximusPicks(r).filter((p) => p.market.type === 'runline')).toHaveLength(0);
  });

  it('holds a signal on probation as a lean, still tagged so it can earn its way back', () => {
    const base = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG });
    const recs = maximusPicks(base).filter((p) => p.market.type === 'total');
    const tiers = [...new Set(recs.map((p) => p.tier))];
    const signals = Object.fromEntries(tiers.map((t) => [`nba_total_${t}`, { probation: true, last: { n: 30, won: 14, lost: 16, winRate: 0.467 }, record: { won: 20, lost: 20 } }]));
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG, signals });
    expect(maximusPicks(r).filter((p) => p.market.type === 'total')).toHaveLength(0);
    for (const was of recs) {
      const now = r.fullSlatePicks.find((p) => p.gameId === was.gameId && p.market.type === 'total');
      expect(now.pickRole).toBe('tracking');
      expect(now.lowSignalReason).toBe('signal_probation');
      expect(now.betScore.components.signal).toBe(`nba_total_${was.tier}`);
    }
    expect(r.fullSlatePicks.filter((p) => p.market.type === 'total')).toHaveLength(5);
  });

  it('tags every recommended pick with the signal that produced it', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG, gameContext: { 'g-3': { rest: REST_SPOT } } });
    for (const p of maximusPicks(r)) {
      const want = p.market.type === 'total' ? `nba_total_${p.tier}` : 'nba_rest_spot';
      expect(p.signal).toBe(want);
      expect(p.betScore.components.signal).toBe(want);
    }
  });

  it('recommends no spread, rest spot or not', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG, gameContext: { 'g-3': { rest: REST_SPOT } } });
    expect(maximusPicks(r).filter((p) => p.market.type === 'runline')).toHaveLength(0);
  });

  it('writes a lean as the engine numbers plus how often reads like it win', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: REST_ONLY });
    const total = r.fullSlatePicks.find((p) => p.market.type === 'total');
    expect(nbaPickSummary(total)).toMatch(/coin flip/);
  });
});

describe('v3.4.0 model on the board', () => {
  const model = {
    margin: -1.5, total: 229.1,
    parts: { ratings: -0.4, rest: -1.1, missed: 0, luck: 0, ratingsTotal: 228, recentTotal: 231 },
    signals: { star: null, luck: 'away', short: null, rest: 'away', agree: 'away' },
    notes: { home: { rest: 1, sat: [{ name: 'Home Star' }], best: null, oppThreeLuck: 0 }, away: { rest: 3, sat: [], best: null, oppThreeLuck: 0.04 } },
  };

  it('takes the spread side from the model margin and saves its parts and the shadow signals', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG, gameContext: { 'g-3': { model, sharp: { spreadHome: -5, total: 225, book: 'circasports' } } } });
    const sp = r.fullSlatePicks.find((p) => p.gameId === 'g-3' && p.market.type === 'runline');
    // Home is laying 4.5 and the model has the road team winning by 1.5.
    expect(sp.selection.side).toBe('away');
    expect(sp.spreadDebug.modelParts).toMatchObject({ ratings: -0.4, rest: -1.1 });
    const m = sp.betScore.components.measure;
    expect(m).toMatchObject({ proj: -1.5, sig: { luck: 'away', rest: 'away', agree: 'away' }, sharp: -5, sharpBk: 'circasports' });
    expect(m.sharpEdge).toBe(-0.5);       // the sharp book has the home team laying more: it leans the other way
    expect(sp.rationale.bullets.join(' ')).toMatch(/Home Star sat out/);
  });

  it('saves the model margin on a rest spot lean too', () => {
    const alone = { ...model, signals: { star: null, luck: null, short: null, rest: 'away', agree: null } };
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG, gameContext: { 'g-3': { model: alone, rest: REST_SPOT } } });
    const sp = r.fullSlatePicks.find((p) => p.gameId === 'g-3' && p.market.type === 'runline');
    expect(sp.signal).toBe('nba_rest_spot');
    expect(sp.tier).toBe('tracking');
    expect(sp.betScore.components.measure.proj).toBe(-1.5);
  });
});

describe('v3.5.0 signal agreement is a recommended spread', () => {
  const model = {
    margin: 6, total: 229.1,
    parts: { ratings: 6, rest: 0, missed: 0, luck: 0, ratingsTotal: 228, recentTotal: 231 },
    signals: { star: null, luck: 'away', short: 'away', rest: null, agree: 'away' },
    notes: { home: { rest: 2, sat: [], best: null, oppThreeLuck: 0 }, away: { rest: 2, sat: [], best: null, oppThreeLuck: 0.04 } },
  };
  const spreadOf = (ctx, signals) => buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG, gameContext: { 'g-3': ctx }, signals })
    .fullSlatePicks.find((p) => p.gameId === 'g-3' && p.market.type === 'runline');

  it('takes the side the signals agree on, even against the ratings, as a tier 2 pick', () => {
    const sp = spreadOf({ model });
    expect(sp.selection.side).toBe('away');
    expect(sp.signal).toBe('nba_signal_agree');
    expect(sp.tier).toBe('tier2');
    expect(sp.modelProb).toBe(shrunkProbability(CALIBRATION.agree));
    expect(sp.outcome.record).toEqual({ won: 539, lost: 446 });
    expect(sp.rationale.bullets.join(' ')).toMatch(/Two of our three spread signals/);
    expect(sp.rationale.bullets.join(' ')).toMatch(/539-446/);
  });

  it('is a lean while its own record is on probation', () => {
    const sp = spreadOf({ model }, { nba_signal_agree: { probation: true } });
    expect(sp.tier).toBe('tracking');
    expect(sp.lowSignalReason).toBe('signal_probation');
    expect(sp.signal).toBe('nba_signal_agree');
  });

  it('is held when a leader on the picked side is on the injury report', () => {
    const sp = spreadOf({ model, keyOut: { away: [{ name: 'Road Star', status: 'questionable' }], home: [] } });
    expect(sp.tier).toBe('tracking');
    expect(sp.signal).toBe('nba_injury_hold');
  });

  it('can be switched off', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: { ...NBA_DEFAULT_CONFIG, outcome: { ...(NBA_DEFAULT_CONFIG.outcome || {}), agreePicks: false } }, gameContext: { 'g-3': { model } } });
    const sp = r.fullSlatePicks.find((p) => p.gameId === 'g-3' && p.market.type === 'runline');
    expect(sp.tier).toBe('tracking');
  });
});
