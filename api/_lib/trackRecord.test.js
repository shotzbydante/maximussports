import { describe, expect, it } from 'vitest';
import { buildTrackRecord, lastSlate, pickWindow } from './trackRecord.js';

let n = 0;
function pick(o) {
  n += 1;
  return {
    id: `p${n}`, game_id: o.game ?? `g${n}`, slate_date: o.date ?? '2026-12-09', tier: o.tier ?? 'tier2', market_type: o.market ?? 'total', selection_side: o.side ?? 'under',
    line_value: o.line ?? 220, price_american: -110, away_team_slug: 'mem', home_team_slug: 'por',
    status: o.status ?? 'won', awayScore: o.as ?? 100, homeScore: o.hs ?? 100, units: o.status === 'lost' ? -1 : o.status === 'push' ? 0 : 0.91,
    locked_at: '2026-12-08T00:00:00Z', created_at: '2026-12-08T00:00:00Z',
  };
}
const wins = (k, o = {}) => Array.from({ length: k }, () => pick({ ...o, status: 'won' }));
const losses = (k, o = {}) => Array.from({ length: k }, () => pick({ ...o, status: 'lost' }));

describe('pickWindow', () => {
  it('takes 7 days when the last week has a winning market', () => {
    const w = pickWindow('nba', '2026-12-10', [...wins(4), ...losses(1)]);
    expect(w.days).toBe(7);
    expect(w.deck.stats[0].record).toBe('4-1');
  });

  it('widens to 14 or 30 days only when the shorter window has nothing that qualifies', () => {
    const old = [...wins(4, { date: '2026-11-20' }), ...losses(1, { date: '2026-11-20' })];
    const lastWeek = [...wins(1), ...losses(2)];
    const w = pickWindow('nba', '2026-12-10', [...old, ...lastWeek]);
    expect(w.days).toBe(30);
    expect(w.from).toBe('2026-11-11');
    expect(w.deck.stats[0].record).toBe('5-3');
  });

  it('never shows a losing market, and returns null when no market wins', () => {
    const picks = [...wins(4), ...losses(1), ...wins(1, { market: 'runline', side: 'home', line: -3 }), ...losses(3, { market: 'runline', side: 'home', line: -3 })];
    const w = pickWindow('nba', '2026-12-10', picks);
    expect(w.deck.stats.map((s) => s.id)).not.toContain('runline');
    expect(pickWindow('nba', '2026-12-10', [...wins(2), ...losses(3)])).toBeNull();
  });

  it('ignores ungraded picks and picks outside 30 days', () => {
    const picks = [...wins(3, { date: '2026-10-01' }), ...Array.from({ length: 6 }, () => pick({ status: 'pending' }))];
    expect(pickWindow('nba', '2026-12-10', picks)).toBeNull();
  });
});

describe('buildTrackRecord', () => {
  it('lists only sports with a winning market, with their best hits', () => {
    const out = buildTrackRecord({
      endDate: '2026-12-10',
      picksBySport: { ncaam: [...wins(3, { side: 'under', line: 150, as: 60, hs: 70 }), ...losses(1)], nfl: [...losses(3)] },
    });
    expect(out.sports.map((s) => s.sport)).toEqual(['ncaam']);
    const c = out.sports[0];
    expect(c.days).toBe(7);
    expect(c.range).toBe('Dec 4 – Dec 10');
    expect(c.hits).toHaveLength(3);
    expect(c.hits[0].pick).toBe('Under 150');
    expect(c.stats[0]).toMatchObject({ record: '3-1', label: 'recommended totals' });
  });
});

describe('lastSlate', () => {
  it('is yesterday in Pacific time', () => {
    expect(lastSlate(new Date('2026-12-11T03:47:00Z'))).toBe('2026-12-09');
    expect(lastSlate(new Date('2026-12-11T09:00:00Z'))).toBe('2026-12-10');
  });
});
