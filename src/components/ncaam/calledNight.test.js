import { describe, expect, it } from 'vitest';
import { parseNight, summarizeNight, marginText, recordText, unitsText } from './calledNight';

const pk = (o) => ({ pickRole: 'hero', tier: 'tier2', market: 'runline', side: 'away', line: 0, status: 'won', units: 0.9, awayScore: 70, homeScore: 60, ...o });

describe('parseNight', () => {
  it('takes a real date only', () => {
    expect(parseNight('2026-12-09')).toBe('2026-12-09');
    expect(parseNight('2026-02-30')).toBe(null);
    expect(parseNight('401873097-runline')).toBe(null);
    expect(parseNight(null)).toBe(null);
  });
});

describe('summarizeNight', () => {
  // Wednesday Dec 9, 2026 as graded: Top Plays 3-1, 8 of 14 recommended cashed.
  const picks = [
    pk({ tier: 'tier1', market: 'total', side: 'over', line: 141, status: 'lost', units: -1, awayScore: 58, homeScore: 80 }),
    pk({ tier: 'tier1', side: 'home', line: 3.5, units: 0.89, awayScore: 90, homeScore: 92, label: 'Siena +3.5' }),
    pk({ tier: 'tier1', market: 'total', side: 'under', line: 146.5, units: 0.95, awayScore: 76, homeScore: 66 }),
    pk({ tier: 'tier1', market: 'total', side: 'over', line: 134.5, units: 0.91, awayScore: 45, homeScore: 96 }),
    ...Array.from({ length: 5 }, () => pk({ status: 'lost', units: -1 })),
    pk({ line: 18.5, units: 0.87, awayScore: 68, homeScore: 75, label: 'Prairie View A&M +18.5' }),
    pk({ line: -2.5, units: 0.85, awayScore: 76, homeScore: 66 }),
    pk({ market: 'total', side: 'over', line: 144.5, units: 0.92, awayScore: 83, homeScore: 67 }),
    pk({ market: 'total', side: 'under', line: 153.5, units: 1.2, awayScore: 55, homeScore: 95 }),
    pk({ line: -4.5, units: 0.85, awayScore: 78, homeScore: 65 }),
    pk({ status: 'pending', units: null }),
    pk({ tier: 'tracking', pickRole: 'tracking', status: 'lost', units: -1 }),
  ];
  const s = summarizeNight({ slates: [{ date: '2026-12-09', picks }] }, '2026-12-09');

  it('counts the night as the post does', () => {
    expect(recordText(s.top)).toBe('3-1');
    expect(unitsText(s.top.units)).toBe('+1.8 units');
    expect(s.all.won).toBe(8);
    expect(s.graded).toBe(14);
    expect(s.topLeads).toBe(true);
  });
  it('puts Top Plays first and finds the best call', () => {
    expect(s.hits[0].tier).toBe('tier1');
    expect(s.best.label).toBe('Prairie View A&M +18.5');
    expect(marginText(s.best)).toBe('covered by 11.5');
  });
  it('is null for a night with nothing graded', () => {
    expect(summarizeNight({ slates: [] }, '2026-12-09')).toBe(null);
  });
});
