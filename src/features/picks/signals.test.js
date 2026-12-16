import { describe, it, expect } from 'vitest';
import { buildSignalScorecard, signalOf, onePerPick, SIGNALS } from './signals.js';

let n = 0;
const row = (over = {}) => {
  n += 1;
  return {
    sport: 'nba', tier: 'tier2', market_type: 'total', selection_side: 'over', model_version: 'nba-picks-v3.1.0',
    slate_date: '2026-12-10', start_time: `2026-12-10T00:${String(n % 60).padStart(2, '0')}:00Z`, game_id: `g${n}`,
    bet_score_components: {}, status: 'won', units: 0.91, clv_points: null, locked_at: '2026-12-09T20:00:00Z', created_at: '2026-12-09T20:00:00Z',
    ...over,
  };
};
const many = (count, over) => Array.from({ length: count }, () => row(over));

describe('signalOf', () => {
  it('reads the tag first, then falls back to sport, market, tier and version', () => {
    expect(signalOf(row({ tier: 'tracking', bet_score_components: { signal: 'nba_total_tier2' } }))).toBe('nba_total_tier2');
    expect(signalOf(row({ tier: 'tier1' }))).toBe('nba_total_tier1');
    expect(signalOf(row({ market_type: 'runline', tier: 'tier3' }))).toBe('nba_rest_spot');
    expect(signalOf(row({ market_type: 'runline', tier: 'tier3', model_version: 'nba-picks-v2.7.0' }))).toBeNull();
    expect(signalOf(row({ tier: 'tracking' }))).toBeNull();
    expect(signalOf(row({ sport: 'ncaam', model_version: 'ncaam-picks-v2.0.0', tier: 'tier3' }))).toBe('ncaam_total');
    // A v2.0.0 spread was taken at one point better: not the v2.1.0 signal.
    expect(signalOf(row({ sport: 'ncaam', model_version: 'ncaam-picks-v2.0.0', market_type: 'runline' }))).toBeNull();
    expect(signalOf(row({ sport: 'ncaam', market_type: 'runline', bet_score_components: { signal: 'ncaam_spread' } }))).toBe('ncaam_spread');
    expect(signalOf(row({ sport: 'nfl', model_version: 'nfl-picks-v3.0.0', driver: 'wind' }))).toBe('nfl_wind_under');
    expect(signalOf(row({ sport: 'nfl', model_version: 'nfl-picks-v3.0.0', market_type: 'runline' }))).toBe('nfl_spread_gap');
    expect(signalOf(row({ bet_score_components: { signal: 'made_up' }, tier: 'tracking' }))).toBeNull();
  });
});

describe('buildSignalScorecard', () => {
  it('adds up a season record, units and closing-line value', () => {
    const card = buildSignalScorecard([
      ...many(17, { tier: 'tier1' }),
      ...many(6, { tier: 'tier1', status: 'lost', units: -1 }),
      row({ tier: 'tier1', status: 'push', units: 0, clv_points: 1 }),
      row({ tier: 'tier1', clv_points: 2 }),
    ]);
    const s = card.signals.nba_total_tier1;
    expect(s.record).toEqual({ won: 18, lost: 6, push: 1 });
    expect(s.winRate).toBe(0.75);
    expect(s.units).toBeCloseTo(18 * 0.91 - 6, 2);
    expect(s.clv).toEqual({ points: 1.5, picks: 2 });
    expect(s.probation).toBe(false);
    expect(Object.keys(card.signals).sort()).toEqual(Object.keys(SIGNALS).sort());
  });

  it('puts a signal on probation only once its window is full and under break-even', () => {
    const short = buildSignalScorecard([...many(10), ...many(19, { status: 'lost', units: -1 })]);
    expect(short.signals.nba_total_tier2.last.n).toBe(29);
    expect(short.signals.nba_total_tier2.probation).toBe(false);
    const full = buildSignalScorecard([...many(15), ...many(15, { status: 'lost', units: -1 })]);
    expect(full.signals.nba_total_tier2.last).toMatchObject({ n: 30, won: 15, lost: 15, winRate: 0.5 });
    expect(full.signals.nba_total_tier2.probation).toBe(true);
    const fine = buildSignalScorecard([...many(16), ...many(14, { status: 'lost', units: -1 })]);
    expect(fine.signals.nba_total_tier2.probation).toBe(false);
  });

  it('judges college signals on their last 100, so one cold night cannot sideline them', () => {
    const college = (n, extra = {}) => many(n, { sport: 'ncaam', market_type: 'total', bet_score_components: { signal: 'ncaam_total' }, ...extra });
    expect(SIGNALS.ncaam_total.window).toBe(100);
    expect(SIGNALS.ncaam_spread.window).toBe(100);
    // 23-27 over 50: under break-even, but the window is not full.
    const night = buildSignalScorecard([...college(23), ...college(27, { status: 'lost', units: -1 })]);
    expect(night.signals.ncaam_total.probation).toBe(false);
    const cold = buildSignalScorecard([...college(50), ...college(50, { status: 'lost', units: -1 })]);
    expect(cold.signals.ncaam_total.last.n).toBe(100);
    expect(cold.signals.ncaam_total.probation).toBe(true);
  });

  it('judges on the newest picks, and counts the ones made as leans while on probation', () => {
    const old = many(30, { status: 'lost', units: -1, slate_date: '2026-11-25', start_time: '2026-11-25T00:00:00Z' });
    const recent = many(30, { tier: 'tracking', bet_score_components: { signal: 'nba_total_tier2' }, slate_date: '2026-12-12', start_time: '2026-12-12T00:00:00Z' });
    const s = buildSignalScorecard([...old, ...recent]).signals.nba_total_tier2;
    expect(s.last).toMatchObject({ n: 30, won: 30, lost: 0 });
    expect(s.probation).toBe(false);
    expect(s.shadow).toBe(30);
    expect(s.record).toMatchObject({ won: 30, lost: 30 });
  });

  it('ignores picks from before the cut-off and prices an old row with no units at -110', () => {
    const s = buildSignalScorecard([row({ slate_date: '2026-05-01' }), row({ units: null }), row({ units: null, status: 'lost' })]).signals.nba_total_tier2;
    expect(s.record).toMatchObject({ won: 1, lost: 1 });
    expect(s.units).toBeCloseTo(-0.09, 2);
  });
});

describe('onePerPick', () => {
  it('keeps the locked row, then the newest', () => {
    const a = row({ game_id: 'x', locked_at: null, created_at: '2026-12-09T22:00:00Z', line_value: 1 });
    const b = row({ game_id: 'x', locked_at: '2026-12-09T20:00:00Z', created_at: '2026-12-09T20:00:00Z', line_value: 2 });
    expect(onePerPick([a, b])).toEqual([b]);
  });
});
