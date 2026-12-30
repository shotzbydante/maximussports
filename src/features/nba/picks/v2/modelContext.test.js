import { describe, it, expect } from 'vitest';
import { gameModelContext, finalsForModel } from './modelContext.js';
import { dayOf } from './model.js';

const ratings = { teams: { bos: { off: 4, def: 3 }, nyk: { off: 1, def: 1 } }, hca: 2.4, mu: 113, games: 900 };
const D = dayOf('2026-12-30');
const game = { gameId: 'g1', startTime: '2026-12-31T00:30:00Z', teams: { home: { slug: 'bos' }, away: { slug: 'nyk' } } };   // Dec 30, 7:30 PM ET
const final = (iso, home, away, hs = 110, as = 104) => ({ startTime: iso, status: 'final', gameState: { isFinal: true }, teams: { home: { slug: home, score: hs }, away: { slug: away, score: as } } });
const notes = (o = {}) => ({
  bos: { lastDay: D - 1, boxed: true, oppThreeLuck: 0.01, missedLastVal: 22, best: { name: 'Jayson Tatum', missedLast: true }, sat: [{ name: 'Jayson Tatum' }], ...o.bos },
  nyk: { lastDay: D - 3, boxed: true, oppThreeLuck: 0, missedLastVal: 0, best: { name: 'Jalen Brunson', missedLast: false }, sat: [], ...o.nyk },
});

describe('nba model context', () => {
  it('turns scoreboard finals into dated results on the Eastern calendar', () => {
    const f = finalsForModel([final('2026-12-30T03:00:00Z', 'lal', 'bos'), { status: 'upcoming', teams: {} }]);
    expect(f).toEqual([{ day: D - 1, home: 'lal', away: 'bos', hp: 110, ap: 104 }]);   // 10 PM ET on Dec 29
  });

  it('projects a game from ratings, rest and who sat out, and names the shadow sides', () => {
    const ctx = gameModelContext({ game, model: { ratings, notes: notes() }, finals: [], injuries: { bos: [], nyk: [] } });
    expect(ctx.parts.ratings).toBeGreaterThan(0);
    expect(ctx.notes.home.rest).toBe(1);
    expect(ctx.notes.away.rest).toBe(3);
    expect(ctx.parts.rest).toBeLessThan(0);          // Boston on a back-to-back
    expect(ctx.parts.missed).toBeLessThan(0);        // and short-handed last night
    expect(ctx.signals).toMatchObject({ star: 'away', short: 'away', rest: 'away', agree: 'away' });
  });

  it('stays quiet about a returning star without an injury report, or when he is out again', () => {
    expect(gameModelContext({ game, model: { ratings, notes: notes() }, finals: [] }).signals.star).toBeNull();
    const out = gameModelContext({ game, model: { ratings, notes: notes() }, finals: [], injuries: { bos: [{ name: 'Jayson Tatum', status: 'out' }] } });
    expect(out.signals.star).toBeNull();
  });

  it('drops who sat out when the box scores are a game behind the scoreboard', () => {
    // Boston played last night per the scoreboard, but the model's last boxed game for it is three days old.
    const stale = notes({ bos: { lastDay: D - 3 } });
    const ctx = gameModelContext({ game, model: { ratings, notes: stale }, finals: finalsForModel([final('2026-12-30T00:30:00Z', 'bos', 'mia')]), injuries: {} });
    expect(ctx.notes.home.rest).toBe(1);
    expect(ctx.notes.home.best).toBeNull();
    expect(ctx.parts.missed).toBe(0);
    expect(ctx.signals.star).toBeNull();
  });

  it('returns nothing without ratings or for a team the ratings have not seen', () => {
    expect(gameModelContext({ game, model: null })).toBeNull();
    expect(gameModelContext({ game: { ...game, teams: { home: { slug: 'bos' }, away: { slug: 'zzz' } } }, model: { ratings, notes: {} } })).toBeNull();
  });
});
