import { describe, it, expect } from 'vitest';
import { week } from '../../../api/seo/_fixtures/nflWeek.js';
import { topCall } from './topCall.js';

describe('topCall', () => {
  it('takes the best-ranked pick whose game has not started', () => {
    // Rank 1 (Bears at Lions) is final; rank 2 is the first still to play.
    const t = topCall(week);
    expect(t.card).toMatchObject({
      type: 'pick', recommended: true, market: 'total', label: 'Over 38', price: -110, book: 'Circa Sports',
      away: { slug: 'raiders', name: 'Raiders', abbrev: 'LV' }, home: { slug: 'browns', name: 'Browns', abbrev: 'CLE' },
      startTime: '2026-11-30T01:20Z', network: 'NBC',
    });
    expect(t.lead).toBe('My top call this week: Over 38 in Raiders at Browns, -110 at Circa Sports.');
    expect(t.why).toBe('Why Over 38 in Raiders at Browns?');
    expect(t.more).toBe('What are your best bets this week?');
  });

  it('words a moneyline without repeating its price, and a lean as a lean', () => {
    const g = { gameId: '1', status: 'upcoming', startTime: '2026-11-29T18:00Z', teams: { away: { slug: 'bears', nickname: 'Bears', abbrev: 'CHI' }, home: { slug: 'lions', nickname: 'Lions', abbrev: 'DET' } } };
    const ml = topCall({ games: [{ ...g, pick: { rank: 1, role: 'recommended', market: 'moneyline', side: 'home', label: 'DET +116', price: 116, book: 'FanDuel' } }] });
    expect(ml.lead).toBe('My top call this week: DET +116 in Bears at Lions at FanDuel.');
    const lean = topCall({ games: [{ ...g, pick: { rank: 1, role: 'lean', market: 'runline', side: 'away', label: 'CHI +3', price: -108, book: 'BetMGM' } }] });
    expect(lean.lead).toBe('My strongest lean this week: CHI +3 in Bears at Lions, -108 at BetMGM.');
    expect(lean.card.recommended).toBe(false);
  });

  it('is nothing when no open game has a public pick', () => {
    expect(topCall(null)).toBeNull();
    expect(topCall({ games: [] })).toBeNull();
    expect(topCall({ games: week.games.filter((g) => g.status === 'final' || !g.pick) })).toBeNull();
  });
});
