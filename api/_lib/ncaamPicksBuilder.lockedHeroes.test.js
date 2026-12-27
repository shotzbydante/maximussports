import { describe, it, expect } from 'vitest';
import { lockedHeroCounts } from './ncaamPicksBuilder.js';

describe('lockedHeroCounts', () => {
  it('counts one locked recommended pick per game and market, by the Eastern date of the game', () => {
    const row = (o) => ({ game_id: '1', market_type: 'total', tier: 'tier2', locked_at: '2026-12-27T15:00:00Z', start_time: '2026-12-28T00:30:00Z', slate_date: '2026-12-27', ...o });
    const out = lockedHeroCounts([
      row({}),
      row({}), // the same pick saved again
      row({ market_type: 'runline' }),
      row({ game_id: '2', tier: 'tracking' }), // a lean
      row({ game_id: '3', locked_at: null }), // not locked
      row({ game_id: '4', start_time: '2026-12-29T01:00:00Z' }), // tomorrow night
    ]);
    expect(out.counts).toEqual({ '2026-12-27': 2, '2026-12-28': 1 });
    expect(out.keys.sort()).toEqual(['1|runline', '1|total', '4|total']);
    expect(lockedHeroCounts()).toEqual({ counts: {}, keys: [] });
  });
});
