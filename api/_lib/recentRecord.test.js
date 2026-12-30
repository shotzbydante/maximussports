import { describe, it, expect } from 'vitest';
import { buildRecent, splitRecent, leanHits } from './recentRecord.js';

const row = (o) => ({
  id: Math.random(), sport: 'nba', slate_date: '2026-12-29', game_id: 'g1', tier: 'tracking', market_type: 'total', selection_side: 'under', line_value: 224.5,
  away_team_slug: 'mil', home_team_slug: 'okc', status: 'won', awayScore: 104, homeScore: 116, units: 0.91, locked_at: '2026-12-29T20:00:00Z', ...o,
});

describe('the last seven days on a home page', () => {
  const picks = [
    row({ game_id: 'g1', tier: 'tier2', status: 'won' }),
    row({ game_id: 'g1', tier: 'tracking', status: 'won' }),                       // same game and market: the recommended row stands
    row({ game_id: 'g2', tier: 'tier1', status: 'lost', units: -1 }),
    row({ game_id: 'g3', tier: 'tier3', market_type: 'runline', selection_side: 'away', line_value: 4.5, status: 'push', units: 0 }),
    row({ game_id: 'g4', tier: 'tracking', status: 'won' }),
    row({ game_id: 'g5', tier: 'tracking', status: 'lost', units: -1 }),
    row({ game_id: 'g6', tier: 'tracking', market_type: 'runline', selection_side: 'home', line_value: -3, awayScore: 100, homeScore: 110, status: 'won', slate_date: '2026-12-30' }),
    row({ game_id: 'g7', tier: 'tracking', market_type: 'moneyline', status: 'won' }),   // a winner call: neither a pick nor a lean
    row({ game_id: 'g8', tier: 'tier2', status: 'won', slate_date: '2026-12-22' }),      // outside the window
    row({ game_id: 'g9', tier: 'tier2', status: 'pending' }),                            // not graded
  ];

  it('counts each game and market once and splits picks from leans', () => {
    const { recommended, leans, from } = splitRecent(picks, '2026-12-30');
    expect(from).toBe('2026-12-24');
    expect(recommended.map((p) => p.game_id).sort()).toEqual(['g1', 'g2', 'g3']);
    expect(leans.map((p) => p.game_id).sort()).toEqual(['g4', 'g5', 'g6']);
  });

  it('reports both records whole, wins and losses', () => {
    const out = buildRecent({ sport: 'nba', endDate: '2026-12-30', picks });
    expect(out.recommended).toMatchObject({ won: 1, lost: 1, push: 1, units: -0.1 });
    expect(out.recommended.byMarket.total).toMatchObject({ won: 1, lost: 1 });
    expect(out.leans).toMatchObject({ won: 2, lost: 1 });
  });

  it('highlights only leans that won, newest first', () => {
    const out = buildRecent({ sport: 'nba', endDate: '2026-12-30', picks });
    expect(out.leans.hits.map((x) => x.gameId)).toEqual(['g6', 'g4']);
    expect(out.leans.hits[0]).toMatchObject({ pick: 'Okc -3', date: '2026-12-30', awayScore: 100, homeScore: 110 });
    expect(out.leans.hits[1].pick).toBe('Under 224.5');
    expect(leanHits(splitRecent(picks, '2026-12-30').leans, 1)).toHaveLength(1);
  });
});
