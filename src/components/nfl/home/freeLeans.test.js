import { describe, it, expect } from 'vitest';
import { freeLeans } from './pickHelpers';

const T = (h) => new Date(Date.UTC(2026, 10, 26, 18) + h * 3600e3).toISOString();
const pick = (gameId, type, score, hours, extra = {}) => ({
  id: `${gameId}-${type}`, gameId, market: { type }, conviction: { score }, matchup: { startTime: T(hours) }, ...extra,
});

describe('freeLeans', () => {
  const thursday = [
    pick('a', 'runline', 45, 0), pick('a', 'moneyline', 25, 0, { ev: -0.02 }), pick('a', 'total', 35, 0),
    pick('b', 'runline', 41, 3), pick('b', 'moneyline', 25, 3, { ev: -0.01 }),
    pick('c', 'runline', 36, 26), pick('c', 'moneyline', 25, 26, { ev: -0.001 }),
  ];
  const sunday = [pick('s', 'runline', 60, 72), pick('s', 'moneyline', 55, 72)];
  const hero = pick('k', 'total', 71, 7, { pickRole: 'hero' });

  it('tops one recommended pick up to three with the best lean in each other market', () => {
    const out = freeLeans([...thursday, ...sunday], [hero]);
    expect(out.map((p) => p.id)).toEqual(['a-runline', 'c-moneyline']);
  });

  it('keeps to the games kicking off next, not a stronger lean days away', () => {
    const out = freeLeans([...thursday, ...sunday], [hero]);
    expect(out.some((p) => p.gameId === 's')).toBe(false);
  });

  it('uses the whole board when fewer than three games kick off soon, led by the next game', () => {
    const out = freeLeans([pick('a', 'runline', 30, 0), ...sunday], []);
    expect(out.map((p) => p.id)).toEqual(['a-runline', 's-moneyline']);
  });

  it('leads with the strongest call on tonight’s game, then the best of the week in the other markets', () => {
    const tonight = [pick('t', 'runline', 43, 0), pick('t', 'total', 39, 0), pick('t', 'moneyline', 25, 0)];
    const week = [pick('s', 'runline', 49, 66), pick('u', 'total', 40, 66), pick('s', 'moneyline', 33, 66)];
    expect(freeLeans([...tonight, ...week], []).map((p) => p.id)).toEqual(['t-runline', 'u-total', 's-moneyline']);
  });

  it('does not lead with the next game when a recommended pick already covers it', () => {
    const rec = pick('t', 'total', 70, 0, { pickRole: 'hero' });
    const out = freeLeans([pick('t', 'runline', 43, 0), pick('s', 'runline', 49, 66), pick('s', 'moneyline', 33, 66)], [rec]);
    expect(out.map((p) => p.id)).toEqual(['s-runline', 's-moneyline']);
  });

  it('adds nothing when three picks are already recommended, and skips held-back calls', () => {
    expect(freeLeans(thursday, [hero, hero, hero])).toEqual([]);
    const held = pick('a', 'runline', 90, 0, { lowSignalReason: 'qb_uncertain' });
    expect(freeLeans([held, ...thursday.slice(3)], [hero])[0].id).toBe('b-runline');
  });

  it('copes with an empty board', () => {
    expect(freeLeans([], [])).toEqual([]);
    expect(freeLeans(undefined, undefined)).toEqual([]);
  });
});

import { movedSinceLock } from './pickHelpers';

describe('movedSinceLock', () => {
  const lock = (line) => ({ lockedAt: '2026-11-25T05:20:00Z', line });
  const under = { gameId: 'g1', market: { type: 'total' }, selection: { side: 'under', label: 'Under 47.5' }, lock: lock(47.5) };
  it('finds a total the market has moved past since the lock', () => {
    const out = movedSinceLock([under], [{ gameId: 'g1', market: { total: 46.5 } }]);
    expect(out).toMatchObject({ label: 'Under 47.5', taken: '47.5', now: '46.5' });
  });
  it('says nothing when the market has not moved our way by half a point', () => {
    expect(movedSinceLock([under], [{ gameId: 'g1', market: { total: 47.5 } }])).toBeNull();
    expect(movedSinceLock([under], [{ gameId: 'g1', market: { total: 48.5 } }])).toBeNull();
    expect(movedSinceLock([{ ...under, lock: undefined }], [{ gameId: 'g1', market: { total: 40 } }])).toBeNull();
  });
  it('reads a spread from the side that was taken', () => {
    const dog = { gameId: 'g2', market: { type: 'runline' }, selection: { side: 'away', label: 'PIT +4' }, lock: lock(4) };
    expect(movedSinceLock([dog], [{ gameId: 'g2', market: { spreadHome: -3 } }])).toMatchObject({ taken: '+4', now: '+3' });
  });
});
