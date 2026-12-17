import { describe, it, expect } from 'vitest';
import { breakdown, chanceOf, closeOf, filterRows, pickLog, sideOf, unitsTrend, weekOf } from './engineAnalytics.js';

const row = (o) => ({ sport: 'ncaam', tier: 'tier1', status: 'won', units: 0.91, clv_points: null, slate_date: '2026-12-10', market_type: 'total', selection_side: 'over', line_value: 147.5, price_american: -110, model_prob: 0.56, ...o });

describe('picks engine analytics', () => {
  const now = new Date('2026-12-17T12:00:00Z');
  const rows = [
    row({}),
    row({ sport: 'nba', status: 'lost', units: -1, slate_date: '2026-12-16', selection_side: 'under' }),
    row({ tier: 'lean', market_type: 'runline', selection_side: 'home', line_value: -4.5, status: 'lost', units: -1 }),
    row({ sport: 'nfl', market_type: 'moneyline', selection_side: 'away', price_american: 140, units: 1.4, slate_date: '2026-11-30' }),
  ];

  it('filters by sport, recommended or lean, window and market', () => {
    expect(filterRows(rows, { now })).toHaveLength(3);
    expect(filterRows(rows, { kind: 'lean', now })).toHaveLength(1);
    expect(filterRows(rows, { kind: 'all', sport: 'ncaam', now })).toHaveLength(2);
    expect(filterRows(rows, { days: 7, now })).toHaveLength(2);
    expect(filterRows(rows, { kind: 'all', market: 'Spread', now })).toHaveLength(1);
  });

  it('names sides, weeks, closes and win chances', () => {
    expect(sideOf(rows[0])).toBe('Over');
    expect(sideOf(rows[2])).toBe('Favorite');
    expect(sideOf(rows[3])).toBe('Underdog');
    expect(weekOf('2026-12-17')).toBe('2026-12-14');
    expect(weekOf('2026-12-14')).toBe('2026-12-14');
    expect(closeOf({ clv_points: 0.5 })).toBe('Beat the close');
    expect(closeOf({ clv_points: null })).toBe('No closing line');
    expect(chanceOf({ model_prob: 0.5 })).toBe('Under 53%');
  });

  it('groups and summarizes by a dimension', () => {
    const g = breakdown(rows, 'market');
    expect(g[0]).toMatchObject({ key: 'Total', picks: 2, record: { won: 1, lost: 1, push: 0 } });
    expect(breakdown(rows, 'week').map((x) => x.key)).toEqual(['2026-12-14', '2026-12-07', '2026-11-30']);
  });

  it('runs units by date and lists newest first', () => {
    expect(unitsTrend(rows).at(-1)).toEqual({ date: '2026-12-16', units: 0.3 });
    expect(pickLog(rows, 2)[0].slate_date).toBe('2026-12-16');
  });
});
