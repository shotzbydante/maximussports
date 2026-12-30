import { describe, it, expect } from 'vitest';
import { snapshotMoments, eventLines, snapshotGames, earlyCsvRow } from './earlyLines.js';
import { nextStep, EXPECTED_COST } from '../../../api/_lib/oddsBackfill.js';
import { earlyStatus, earlyPicks, earlyLabel } from './lineHistory.js';

describe('historical snapshot plan', () => {
  const now = Date.UTC(2026, 11, 30, 18);
  it('asks for the same snapshots the purchase was costed on', () => {
    expect(snapshotMoments({ sport: 'nfl', from: 2022, to: 2026, now })).toHaveLength(114);
    expect(snapshotMoments({ sport: 'nba', from: 2022, to: 2026, every: 2, now })).toHaveLength(548);
  });
  it('asks only for Tuesdays at noon Eastern for the NFL', () => {
    const list = snapshotMoments({ sport: 'nfl', from: 2025, to: 2025, now });
    expect(list.every((d) => d.getUTCDay() === 2)).toBe(true);
    expect(list[0].toISOString()).toBe('2025-09-02T16:00:00.000Z');   // noon EDT
    expect(list[list.length - 1].getUTCHours()).toBe(17);             // noon EST
  });
});

describe('a snapshot', () => {
  const book = (key, spread, total) => ({ key, markets: [
    { key: 'spreads', outcomes: [{ name: 'Home', point: spread }, { name: 'Away', point: -spread }] },
    { key: 'totals', outcomes: [{ name: 'Over', point: total }, { name: 'Under', point: total }] },
  ] });
  const ev = { id: 'e1', commence_time: '2025-09-07T17:00:00Z', home_team: 'Home', away_team: 'Away', bookmakers: [book('a', -3, 44.5), book('b', -3.5, 45), book('pinnacle', -3, 45)] };
  it('takes the median across books and keeps Pinnacle beside it', () => {
    expect(eventLines(ev)).toEqual({ spreadHome: -3, total: 45, books: 3, sharpSpread: -3, sharpTotal: 45 });
  });
  it('keeps only games that start after it and inside the horizon', () => {
    const at = new Date('2025-09-02T16:00:00Z');
    const snap = { timestamp: '2025-09-02T15:55:00Z', data: [ev, { ...ev, id: 'late', commence_time: '2025-09-14T17:00:00Z' }, { ...ev, id: 'past', commence_time: '2025-09-01T17:00:00Z' }] };
    const games = snapshotGames('nfl', snap, at);
    expect(games.map((g) => g.eventId)).toEqual(['e1']);
    expect(earlyCsvRow(games[0])).toBe('nfl,2025-09-02T15:55:00.000Z,2025-09-07T17:00:00Z,2025-09-07,Home,Away,-3,45,3,-3,45');
  });
});

describe('the purchase stops by itself', () => {
  const now = Date.UTC(2026, 11, 30, 18);
  const recent = new Date(now - 3600e3).toISOString();
  const old = new Date(now - 30 * 3600e3).toISOString();
  it('runs until every snapshot is in', () => {
    expect(nextStep(null, 114, { now })).toEqual({ go: true, status: 'running' });
    expect(nextStep({ idx: 114, status: 'running' }, 114, { now })).toEqual({ go: false, status: 'done' });
  });
  it('waits a day after the API refuses, then tries once more', () => {
    expect(nextStep({ idx: 0, status: 'refused', updated_at: recent }, 114, { now }).go).toBe(false);
    expect(nextStep({ idx: 0, status: 'refused', updated_at: old }, 114, { now }).go).toBe(true);
  });
  it('never spends past its budget', () => {
    expect(nextStep({ idx: 5, status: 'running' }, 114, { now, budget: 1000, spentAll: 1000 - EXPECTED_COST + 1 })).toEqual({ go: false, status: 'over_budget' });
  });
  it('stays stopped while the key is at the floor kept for the live boards', () => {
    expect(nextStep({ idx: 5, status: 'low_quota', remaining: 3010, updated_at: recent }, 114, { now, floor: 3000 }).go).toBe(false);
  });
});

describe('early picks change with the line', () => {
  const under = { market: 'total', side: 'under', open_line: 231.5 };
  const dog = { market: 'runline', side: 'away', open_line: -6.5 };   // home lays 6.5, we take the road team +6.5
  it('is open at the opener and within reach of it', () => {
    expect(earlyStatus(under, 231.5)).toEqual({ state: 'open', moved: 0 });
    expect(earlyStatus(under, null).state).toBe('open');
  });
  it('is gone once the line has moved half a point toward our side', () => {
    expect(earlyStatus(under, 231)).toEqual({ state: 'gone', moved: 0.5 });
    expect(earlyStatus(dog, -5.5)).toEqual({ state: 'gone', moved: 1 });     // now only +5.5
    expect(earlyStatus({ market: 'runline', side: 'home', open_line: -3 }, -4)).toEqual({ state: 'gone', moved: 1 });
  });
  it('is a better number when the line moves the other way', () => {
    expect(earlyStatus(under, 233)).toEqual({ state: 'better', moved: -1.5 });
    expect(earlyStatus(dog, -7.5)).toEqual({ state: 'better', moved: -1 });
  });
  it('names the call at a number', () => {
    expect(earlyLabel(under, 231.5)).toBe('Under 231.5');
    expect(earlyLabel(dog, -6.5, { home: 'Bulls', away: 'Celtics' })).toBe('Celtics +6.5');
  });
  it('lists calls of 3+ points on games still to start, live ones first', () => {
    const now = Date.parse('2026-12-30T18:00:00Z');
    const games = [
      { gameId: 'a', startTime: '2026-12-31T00:00:00Z', spreadHome: -5.5, total: 220, home: { name: 'Bulls' }, away: { name: 'Celtics' } },
      { gameId: 'b', startTime: '2026-12-31T01:00:00Z', spreadHome: -2, total: 231.5, home: { name: 'Kings' }, away: { name: 'Suns' } },
      { gameId: 'c', startTime: '2026-12-30T17:00:00Z', spreadHome: -2, total: 210, home: { name: 'Heat' }, away: { name: 'Nets' } },
    ];
    const calls = [
      { game_id: 'a', market: 'runline', side: 'away', open_line: -6.5, gap: 3.7, proj: -2.8 },
      { game_id: 'b', market: 'total', side: 'under', open_line: 231.5, gap: 3.9, proj: 227.6 },
      { game_id: 'b', market: 'runline', side: 'home', open_line: -2, gap: 1.2, proj: 3.2 },    // under 3 points: not shown
      { game_id: 'c', market: 'total', side: 'over', open_line: 210, gap: 5, proj: 215 },       // already started
    ];
    const out = earlyPicks(calls, games, now);
    expect(out.map((e) => [e.gameId, e.state])).toEqual([['b', 'open'], ['a', 'gone']]);
    expect(out[1]).toMatchObject({ label: 'Celtics +6.5', nowLabel: 'Celtics +5.5', moved: 1 });
  });
});
