import { describe, it, expect } from 'vitest';
import { lineMove } from './lineMove.js';

describe('lineMove', () => {
  it('reports a spread locked at more points than the market gives now', () => {
    expect(lineMove({ market: 'runline', side: 'home', line: 6.5, consensus: { spreadHome: 5.5 } }))
      .toEqual({ locked: '+6.5', now: '+5.5', gap: 1, unit: 'points' });
    // Away side: a home line of -5.5 is +5.5 for the away team.
    expect(lineMove({ market: 'runline', side: 'away', line: -3, consensus: { spreadHome: 4 } }))
      .toMatchObject({ locked: '-3', now: '-4' });
  });

  it('says nothing when the market moved the other way or not at all', () => {
    expect(lineMove({ market: 'runline', side: 'home', line: 5.5, consensus: { spreadHome: 6.5 } })).toBeNull();
    expect(lineMove({ market: 'runline', side: 'home', line: 3, consensus: { spreadHome: 3 } })).toBeNull();
    expect(lineMove({ market: 'total', side: 'over', line: 44, consensus: { total: 43.5 } })).toBeNull();
  });

  it('reads totals from the side of the bet', () => {
    expect(lineMove({ market: 'total', side: 'over', line: 38, consensus: { total: 39.5 } })).toMatchObject({ locked: 'Over 38', now: '39.5', gap: 1.5 });
    expect(lineMove({ market: 'total', side: 'under', line: 42.5, consensus: { total: 40.5 } })).toMatchObject({ locked: 'Under 42.5', now: '40.5', gap: 2 });
  });

  it('compares moneylines by implied chance, and ignores a sliver', () => {
    expect(lineMove({ market: 'moneyline', side: 'home', price: -167, consensus: { moneyline: { home: -185, away: 160 } } }))
      .toMatchObject({ locked: '-167', now: '-185', unit: 'price' });
    expect(lineMove({ market: 'moneyline', side: 'away', price: 150, consensus: { moneyline: { home: -170, away: 140 } } }))
      .toMatchObject({ locked: '+150', now: '+140' });
    expect(lineMove({ market: 'moneyline', side: 'home', price: -167, consensus: { moneyline: { home: -170 } } })).toBeNull();
  });

  it('needs both numbers', () => {
    expect(lineMove({ market: 'runline', side: 'home', line: 6.5, consensus: {} })).toBeNull();
    expect(lineMove({ market: 'moneyline', side: 'home', price: null, consensus: { moneyline: { home: -110 } } })).toBeNull();
    expect(lineMove({})).toBeNull();
  });
});
