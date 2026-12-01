import { describe, it, expect } from 'vitest';
import { lockTimeFor, cardPhase, locksDue, nextPicksWeek, zonedTime } from './lockSchedule.js';
import { freezeLockedCards } from './locks.js';
import { gameContext, reviewSignals } from './review.js';
import { draftLabel } from '../../../../components/nfl/home/pickHelpers.js';

const pt = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', hour: 'numeric', minute: '2-digit' });

describe('lock times', () => {
  it('locks Thursday games on Wednesday and everything else on Friday, 9 AM Pacific', () => {
    expect(pt(lockTimeFor('2026-12-04T01:15:00Z').lockAt)).toBe('Wed 9:00 AM');   // Thursday night
    expect(pt(lockTimeFor('2026-12-06T18:00:00Z').lockAt)).toBe('Fri 9:00 AM');   // Sunday early
    expect(pt(lockTimeFor('2026-12-07T01:20:00Z').lockAt)).toBe('Fri 9:00 AM');   // Sunday night
    expect(pt(lockTimeFor('2026-12-08T01:15:00Z').lockAt)).toBe('Fri 9:00 AM');   // Monday night
    expect(pt(lockTimeFor('2026-12-19T21:30:00Z').lockAt)).toBe('Fri 9:00 AM');   // Saturday
    expect(lockTimeFor('2026-12-04T01:15:00Z').key).toBe('wednesday');
  });

  it('handles Thanksgiving and Black Friday', () => {
    expect(pt(lockTimeFor('2026-11-26T17:30:00Z').lockAt)).toBe('Wed 9:00 AM');
    expect(pt(lockTimeFor('2026-11-27T20:00:00Z').lockAt)).toBe('Fri 9:00 AM');
  });

  it('is 9 AM Pacific on both sides of a daylight-saving change', () => {
    expect(new Date(lockTimeFor('2026-09-13T17:00:00Z').lockAt).toISOString()).toBe('2026-09-11T16:00:00.000Z');  // PDT
    expect(new Date(lockTimeFor('2026-11-08T18:00:00Z').lockAt).toISOString()).toBe('2026-11-06T17:00:00.000Z');  // PST
    expect(zonedTime({ y: 2026, m: 12, d: 4, h: 9 }, 'America/Los_Angeles')).toBe(Date.parse('2026-12-04T17:00:00Z'));
  });

  it('locks a game with no lock time before kickoff as soon as it is seen', () => {
    const tuesday = lockTimeFor('2026-12-08T22:00:00Z');                         // a Tuesday afternoon game
    expect(tuesday.key).toBe('on_sight');
    expect(tuesday.lockAt).toBeLessThan(Date.parse('2026-12-08T22:00:00Z'));
  });

  it('is a draft before the lock and locked from then on', () => {
    const sunday = '2026-12-06T18:00:00Z';
    expect(cardPhase(sunday, Date.parse('2026-12-01T22:00:00Z'))).toMatchObject({ phase: 'draft', lockLabel: 'Fri 9 AM PT' });
    expect(cardPhase(sunday, Date.parse('2026-12-04T17:00:00Z')).phase).toBe('locked');
    expect(cardPhase(null).phase).toBe('draft');
  });

  it('reports the lock times that passed since the last build', () => {
    const kicks = [Date.parse('2026-12-04T01:15:00Z'), Date.parse('2026-12-06T18:00:00Z'), Date.parse('2026-12-07T21:25:00Z')];
    const wed = Date.parse('2026-12-02T17:00:00Z'), fri = Date.parse('2026-12-04T17:00:00Z');
    expect(locksDue(kicks, wed - 600_000, wed + 300_000)).toEqual([wed]);
    expect(locksDue(kicks, wed + 300_000, wed + 900_000)).toEqual([]);
    expect(locksDue(kicks, fri - 600_000, fri + 60_000)).toEqual([fri]);
  });
});

describe('the board week', () => {
  const page = (week, seasonType, finals) => ({ ok: true, week, seasonType, games: finals.map((f) => ({ gameState: { isFinal: f } })) });

  it('moves to the next week once every game is final', () => {
    expect(nextPicksWeek(page(12, 2, [true, true]))).toEqual({ week: 13, seasonType: 2 });
    expect(nextPicksWeek(page(12, 2, [true, false]))).toBeNull();
  });

  it('goes from week 18 to the playoffs, skips the Pro Bowl and stops after the Super Bowl', () => {
    expect(nextPicksWeek(page(18, 2, [true]))).toEqual({ week: 1, seasonType: 3 });
    expect(nextPicksWeek(page(3, 3, [true]))).toEqual({ week: 5, seasonType: 3 });
    expect(nextPicksWeek(page(5, 3, [true]))).toBeNull();
  });

  it('stays put with no games or no page', () => {
    expect(nextPicksWeek({ ok: true, week: 12, seasonType: 2, games: [] })).toBeNull();
    expect(nextPicksWeek({ ok: false })).toBeNull();
  });
});

describe('a locked card is frozen', () => {
  const pick = (id, gameId, type, role, phase) => ({
    id, gameId, market: { type }, pickRole: role, tier: role === 'hero' ? 'tier2' : 'tracking',
    card: { phase }, rationale: { pickRole: role }, flags: {}, conviction: { score: 60 }, betScore: { total: 0.6 },
    selection: { side: 'home' },
  });
  const board = () => {
    const late = pick('g1-total-over', 'g1', 'total', 'hero', 'locked');
    const draft = pick('g2-runline-home', 'g2', 'runline', 'hero', 'draft');
    const fresh = pick('g3-runline-home', 'g3', 'runline', 'hero', 'locked');
    return {
      topPick: late, tiers: { tier1: [], tier2: [late, draft, fresh], tier3: [] },
      fullSlatePicks: [late, draft, fresh], heroPicks: [late, draft, fresh], trackingPicks: [],
      categories: { pickEms: [], ats: [draft, fresh], leans: [], totals: [late] },
      byGame: [{ gameId: 'g1', picks: { total: late } }, { gameId: 'g2', picks: { runline: draft } }, { gameId: 'g3', picks: { runline: fresh } }],
      meta: {},
    };
  };
  const rows = [{ game_id: 'g1', market_type: 'runline', tier: 'tracking', locked_at: '2026-12-04T17:00:00Z' }];

  it('turns a pick found after the lock into a tracked late find', () => {
    const out = freezeLockedCards(board(), rows);
    const g1 = out.fullSlatePicks.find((p) => p.gameId === 'g1');
    expect(g1).toMatchObject({ pickRole: 'tracking', tier: 'tracking', lowSignalReason: 'after_lock' });
    expect(g1.why).toMatch(/Late find/);
    expect(out.byGame[0].picks.total.lowSignalReason).toBe('after_lock');
    expect(out.categories.totals).toEqual([]);
    expect(out.meta.lateFinds).toBe(1);
  });

  it('leaves draft cards, and locked-time cards that have not been locked yet, alone', () => {
    const out = freezeLockedCards(board(), rows);
    expect(out.heroPicks.map((p) => p.id)).toEqual(['g2-runline-home', 'g3-runline-home']);
    expect(out.topPick.id).toBe('g2-runline-home');
  });

  it('returns the board unchanged when nothing is frozen', () => {
    const b = board();
    expect(freezeLockedCards(b, [])).toBe(b);
  });
});

describe('late finds in the review', () => {
  it('are saved before kickoff and graded on their own ticket', () => {
    const g = {
      gameId: '9', week: 13, startTime: '2026-12-06T18:00:00Z', homeTeam: { abbrev: 'NYG' }, awayTeam: { abbrev: 'NO' },
      market: { spreadHome: -4.5, total: 41 },
      picks: { runline: { lowSignalReason: 'after_lock', market: { type: 'runline', line: -4, priceAmerican: 100 }, selection: { side: 'home' } } },
    };
    const context = gameContext(g);
    expect(context.late).toEqual([{ market: 'runline', side: 'home', line: -4, price: 100 }]);
    const out = reviewSignals({ context, close: { spread_home: -4.5 }, final: { home: 24, away: 20 } });
    expect(out.find((s) => s.signal === 'late_find')).toMatchObject({ status: 'push', by: 0, price: 100 });
  });
});

describe('the draft label', () => {
  it('shows until the card locks, and never on a locked pick', () => {
    expect(draftLabel({ card: { phase: 'draft', lockLabel: 'Fri 9 AM PT' } })).toBe('Draft · locks Fri 9 AM PT');
    expect(draftLabel({ card: { phase: 'locked' } })).toBeNull();
    expect(draftLabel({ card: { phase: 'draft' }, lock: { lockedAt: 'x' } })).toBeNull();
    expect(draftLabel({})).toBeNull();
  });
});
