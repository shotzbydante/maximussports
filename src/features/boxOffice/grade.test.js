import { describe, it, expect } from 'vitest';
import { gradePick, standingOf, tally } from './grade.js';
import { editionBySlug } from './editions.js';

describe('gradePick', () => {
  it('grades totals', () => {
    expect(gradePick({ market: 'total', side: 'under', line: 47.5 }, { away: 19, home: 21 })).toBe('hit');
    expect(gradePick({ market: 'total', side: 'over', line: 226.5 }, { away: 85, home: 131 })).toBe('miss');
    expect(gradePick({ market: 'total', side: 'over', line: 40 }, { away: 19, home: 21 })).toBe('push');
  });
  it('grades spreads from the side that has the line', () => {
    expect(gradePick({ market: 'spread', side: 'home', line: -6.5 }, { away: 85, home: 131 })).toBe('hit');
    expect(gradePick({ market: 'spread', side: 'home', line: 3 }, { away: 24, home: 20 })).toBe('miss');
    expect(gradePick({ market: 'spread', side: 'home', line: 3 }, { away: 23, home: 20 })).toBe('push');
    expect(gradePick({ market: 'spread', side: 'away', line: -3.5 }, { away: 27, home: 20 })).toBe('hit');
  });
  it('does not grade what it cannot read', () => {
    expect(gradePick(null, { away: 1, home: 2 })).toBe(null);
    expect(gradePick({ market: 'total', side: 'over', line: 40 }, { away: null, home: 21 })).toBe(null);
    expect(gradePick({ market: 'moneyline', side: 'home', line: 0 }, { away: 1, home: 2 })).toBe(null);
    expect(gradePick({ market: 'total', side: 'home', line: 40 }, { away: 1, home: 2 })).toBe(null);
  });
});

describe('standingOf', () => {
  const pick = { bet: { market: 'spread', side: 'home', line: -1 }, startTime: '2026-12-25T22:00:00Z' };
  const at = (iso) => new Date(iso).getTime();
  it('uses the clock before the game', () => {
    expect(standingOf(pick, null, at('2026-12-25T21:00:00Z')).state).toBe('upcoming');
  });
  it('shows a live score without grading it', () => {
    const game = { status: 'live', teams: { away: { score: 7 }, home: { score: 22 } }, gameState: { periodLabel: '6:40 - 1st' } };
    expect(standingOf(pick, game, at('2026-12-25T22:20:00Z'))).toEqual({ state: 'live', score: { away: 7, home: 22 }, period: '6:40 - 1st', result: null });
  });
  it('grades a final from the feed', () => {
    const game = { status: 'final', teams: { away: { score: 100 }, home: { score: 110 } } };
    expect(standingOf(pick, game, at('2026-12-26T02:00:00Z')).result).toBe('hit');
  });
  it('a final in the edition wins over the feed', () => {
    const game = { status: 'live', teams: { away: { score: 0 }, home: { score: 0 } } };
    expect(standingOf({ ...pick, final: { away: 90, home: 80 } }, game).result).toBe('miss');
  });
  it('with no feed, a started game is in play and then over with no grade', () => {
    expect(standingOf(pick, null, at('2026-12-25T23:00:00Z')).state).toBe('live');
    expect(standingOf(pick, null, at('2026-12-26T06:00:00Z'))).toEqual({ state: 'final', score: null, period: '', result: null });
  });
});

describe('the Christmas edition', () => {
  const ed = editionBySlug('maximus-claus');
  it('every pick can be graded', () => {
    for (const p of ed.picks) expect(gradePick(p.bet, { away: 10, home: 20 }), p.id).not.toBe(null);
  });
  it('is graded from its own finals, 4-3, with no feed', () => {
    const done = ed.picks.filter((p) => p.final).map((p) => [p.label, gradePick(p.bet, p.final)]);
    expect(done).toEqual([
      ['Under 47.5', 'hit'], ['Broncos +3', 'miss'], ['Seahawks -3.5', 'hit'],
      ['Over 226.5', 'miss'], ['Celtics -6.5', 'hit'], ['Lakers -1', 'miss'], ['Under 235.5', 'hit'],
    ]);
    expect(tally(ed.picks.map((p) => standingOf(p, null, 0)))).toEqual({ hit: 4, miss: 3, push: 0 });
  });
});
