/**
 * Engine 3.0.0: picks chosen and ranked by calibrated win chance (outcome.js).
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

describe('nba outcome', () => {
  it('is engine 3.0.0', () => {
    expect(NBA_MODEL_VERSION).toBe('nba-picks-v3.0.0');
  });

  it('backs the rested road team against a home team on the second night, at its shrunk record', () => {
    const o = spreadOutcome(REST_SPOT);
    expect(o.side).toBe('away');
    expect(o.prob).toBeCloseTo(shrunkProbability(CALIBRATION.restSpot), 3);
    expect(o.prob).toBeGreaterThan(PROB_BARS.tier3);
    expect(o.prob).toBeLessThan(PROB_BARS.tier2);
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
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG });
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
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG });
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

  it('recommends the rested road team, whichever side the old engine took', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG, gameContext: { 'g-3': { rest: REST_SPOT } } });
    expect(r.heroPicks).toHaveLength(1);
    const p = r.heroPicks[0];
    expect(p.gameId).toBe('g-3');
    expect(p.market.type).toBe('runline');
    expect(p.selection.side).toBe('away');
    expect(p.market.line).toBe(4.5);
    expect(p.tier).toBe('tier3');
    expect(p.modelProb).toBeCloseTo(shrunkProbability(CALIBRATION.restSpot), 3);
    expect(p.conviction.score).toBeGreaterThanOrEqual(65);
    expect(r.topPick.id).toBe(p.id);
    expect(nbaPickSummary(p)).toMatch(/played last night/);
    // Still one spread call on the game.
    expect(r.fullSlatePicks.filter((x) => x.gameId === 'g-3' && x.market.type === 'runline')).toHaveLength(1);
  });

  it('writes a lean as the engine numbers plus how often reads like it win', () => {
    const r = buildNbaPicksV2({ games: SLATE, config: NBA_DEFAULT_CONFIG });
    const total = r.fullSlatePicks.find((p) => p.market.type === 'total');
    expect(nbaPickSummary(total)).toMatch(/coin flip/);
  });
});
