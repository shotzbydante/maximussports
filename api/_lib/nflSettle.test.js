import { describe, it, expect } from 'vitest';
import { closingValueDue } from './nflSettle.js';
import { replacedLeans, resolvePicks } from './nflPicksStore.js';

describe('closingValueDue', () => {
  const now = Date.parse('2026-11-22T23:07:00Z');
  const pick = (over = {}) => ({ locked_at: '2026-11-22T04:02:00Z', start_time: '2026-11-22T18:00:00Z', clv_ev: null, ...over });

  it('is due once the game has kicked off', () => {
    expect(closingValueDue(pick(), now)).toBe(true);
  });
  it('waits for a game later on the same slate: its closing line does not exist yet', () => {
    // Sunday night kicks off at 01:20 UTC; the early games are graded at 23:07.
    expect(closingValueDue(pick({ start_time: '2026-11-23T01:20:00Z' }), now)).toBe(false);
  });
  it('skips picks that are not locked, already have a value, or have no kickoff time', () => {
    expect(closingValueDue(pick({ locked_at: null }), now)).toBe(false);
    expect(closingValueDue(pick({ clv_ev: -0.02 }), now)).toBe(false);
    expect(closingValueDue(pick({ start_time: null }), now)).toBe(false);
  });
});

describe('replacedLeans', () => {
  const row = (id, tier, side, locked_at, over = {}) => ({ id, game_id: '401873088', market_type: 'runline', selection_side: side, tier, locked_at, ...over });
  // Saturday: Colts +5.5 goes out as a lean. Sunday morning the engine recommends Giants -4.5.
  const rows = [
    row('lean', 'tracking', 'home', '2026-11-28T18:00:23Z'),
    row('pick', 'tier2', 'away', '2026-11-29T05:40:18Z'),
    row('total', 'tracking', 'over', '2026-11-28T18:00:23Z', { market_type: 'total' }),
    row('unlocked', 'tracking', 'home', null),
  ];
  it('finds the published lean a recommended pick replaced, and only that', () => {
    expect(replacedLeans(rows).map((p) => p.id)).toEqual(['lean']);
    expect(replacedLeans([])).toEqual([]);
  });
  it('leaves the record alone: the recommended pick is still the one that counts', () => {
    expect(resolvePicks(rows).map((p) => p.id).sort()).toEqual(['pick', 'total']);
  });
});
