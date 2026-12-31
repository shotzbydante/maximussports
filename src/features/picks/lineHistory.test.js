import { describe, it, expect } from 'vitest';
import { foldLines, earlyCall, gradeEarlyCall, summarizeEarly } from './lineHistory.js';

const NOW = Date.parse('2026-12-30T18:00:00Z');
const START = '2026-12-31T00:30:00Z';
const g = (o = {}) => ({ gameId: 'g1', startTime: START, spreadHome: -4.5, total: 224.5, projMargin: 8, projTotal: 220, home: 'bos', away: 'nyk', ...o });

describe('line history', () => {
  it('records a game the first time it has a number, with a call on each market', () => {
    const { rows, firsts, next } = foldLines(null, [g()], NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'g1', first: true });
    expect(firsts.map((f) => f.market)).toEqual(['runline', 'total']);
    expect(next.g1).toMatchObject({ spreadHome: -4.5, total: 224.5 });
  });

  it('records nothing when no number moved, and one row when one did', () => {
    const { next } = foldLines(null, [g()], NOW);
    expect(foldLines(next, [g()], NOW + 3600e3).rows).toHaveLength(0);
    const moved = foldLines(next, [g({ total: 226 })], NOW + 3600e3);
    expect(moved.rows).toHaveLength(1);
    expect(moved.rows[0].first).toBe(false);
    expect(moved.firsts).toHaveLength(0);        // an early call is made once, at the first number
    expect(moved.next.g1.total).toBe(226);
  });

  it('makes the total call when the total posts after the spread', () => {
    const a = foldLines(null, [g({ total: null })], NOW);
    expect(a.firsts.map((f) => f.market)).toEqual(['runline']);
    const b = foldLines(a.next, [g()], NOW + 3600e3);
    expect(b.firsts.map((f) => f.market)).toEqual(['total']);
  });

  it('skips games that have started or have no line, and forgets old games', () => {
    expect(foldLines(null, [g({ startTime: '2026-12-30T17:00:00Z' })], NOW).rows).toHaveLength(0);
    expect(foldLines(null, [g({ spreadHome: null, total: null })], NOW).rows).toHaveLength(0);
    const old = { stale: { startTime: '2026-12-01T00:00:00Z', spreadHome: -3, total: 210 } };
    expect(foldLines(old, [], NOW).next).toEqual({});
  });

  it('calls the side the projection is on, with the gap in points', () => {
    expect(earlyCall({ game: g(), market: 'runline' }, NOW)).toMatchObject({ side: 'home', open_line: -4.5, gap: 3.5, hours_out: 6.5 });
    expect(earlyCall({ game: g({ projMargin: 2 }), market: 'runline' }, NOW)).toMatchObject({ side: 'away', gap: 2.5 });
    expect(earlyCall({ game: g(), market: 'total' }, NOW)).toMatchObject({ side: 'under', open_line: 224.5, gap: 4.5 });
    expect(earlyCall({ game: g({ projTotal: null }), market: 'total' }, NOW)).toBeNull();
    expect(earlyCall({ game: g({ projMargin: 4.5 }), market: 'runline' }, NOW)).toBeNull();
  });

  it('grades a call at its own number and at the close, and measures the move toward it', () => {
    const home = { market: 'runline', side: 'home', open_line: -4.5 };
    expect(gradeEarlyCall(home, { home: 110, away: 104 }, -6.5)).toEqual({ status: 'won', clv: 2, close_status: 'lost' });
    expect(gradeEarlyCall({ ...home, side: 'away' }, { home: 110, away: 104 }, -6.5)).toEqual({ status: 'lost', clv: -2, close_status: 'won' });
    const under = { market: 'total', side: 'under', open_line: 224.5 };
    expect(gradeEarlyCall(under, { home: 110, away: 112 }, 221.5)).toEqual({ status: 'won', clv: 3, close_status: 'lost' });
    expect(gradeEarlyCall({ market: 'total', side: 'over', open_line: 222 }, { home: 110, away: 112 }, null)).toEqual({ status: 'push', clv: null, close_status: null });
  });

  it('summarizes by sport, market and gap, with the same calls at the close', () => {
    const rows = [
      { sport: 'nba', market: 'total', gap: 4.5, status: 'won', close_status: 'lost', clv: 2 },
      { sport: 'nba', market: 'total', gap: 3.2, status: 'lost', close_status: 'lost', clv: -1 },
      { sport: 'nba', market: 'total', gap: 1, status: 'won', close_status: 'won', clv: 0 },
      { sport: 'nba', market: 'total', gap: 5, status: 'pending' },
    ];
    const s = summarizeEarly(rows).nba.total;
    expect(s.gap_3_plus).toMatchObject({ won: 1, lost: 1, closeWon: 0, closeLost: 2, movedFor: 1, movedAgainst: 1, winRate: 0.5, clv: 0.5 });
    expect(Object.values(s).reduce((n, b) => n + b.won + b.lost, 0)).toBe(5);   // each call in its own bucket, plus the 3+ roll-up
  });
});

describe('early pick markets', () => {
  it('shows NFL early picks for totals only, and every market elsewhere', async () => {
    const { earlyPicks, EARLY_MARKETS } = await import('./lineHistory.js');
    const games = [{ gameId: 'g1', startTime: '2027-01-03T18:00:00Z', spreadHome: -6.5, total: 44, home: { name: 'Jaguars' }, away: { name: 'Commanders' } }];
    const calls = [
      { game_id: 'g1', market: 'runline', side: 'home', open_line: -6.5, gap: 5, proj: 11.5 },
      { game_id: 'g1', market: 'total', side: 'under', open_line: 44, gap: 3.5, proj: 40.5 },
    ];
    const now = Date.parse('2026-12-30T18:00:00Z');
    expect(EARLY_MARKETS.nfl).toEqual(['total']);
    expect(earlyPicks(calls, games, now, EARLY_MARKETS.nfl).map((e) => e.market)).toEqual(['total']);
    expect(earlyPicks(calls, games, now, null).map((e) => e.market)).toEqual(['runline', 'total']);
  });

  it('shows NBA early picks for totals at 6 or more points only', async () => {
    const { earlyPicks, earlyRule } = await import('./lineHistory.js');
    const games = ['g1', 'g2'].map((gameId) => ({ gameId, startTime: '2027-01-03T18:00:00Z', spreadHome: -4.5, total: 224.5, home: { name: 'Celtics' }, away: { name: 'Knicks' } }));
    const calls = [
      { game_id: 'g1', market: 'runline', side: 'home', open_line: -4.5, gap: 7 },
      { game_id: 'g1', market: 'total', side: 'under', open_line: 224.5, gap: 5.9 },
      { game_id: 'g2', market: 'total', side: 'over', open_line: 224.5, gap: 6 },
    ];
    const now = Date.parse('2026-12-30T18:00:00Z');
    const nba = earlyRule('nba');
    expect(nba).toEqual({ markets: ['total'], gaps: { total: 6 } });
    expect(earlyPicks(calls, games, now, nba.markets, nba.gaps).map((e) => [e.gameId, e.market])).toEqual([['g2', 'total']]);
    expect(earlyRule('nfl')).toEqual({ markets: ['total'], gaps: null });
    expect(earlyRule('ncaam')).toEqual({ markets: null, gaps: null });
  });
});
