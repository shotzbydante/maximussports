/** The shadow tests added by the Dec 30, 2026 audit: NBA signals, the sharp book's number, the old NBA total. */
import { describe, it, expect } from 'vitest';
import { buildShadowTests } from './signals.js';
import { sharpExtra, sharpLines } from './measure.js';

let n = 0;
const row = (over = {}) => {
  n += 1;
  return {
    sport: 'nba', tier: 'tracking', market_type: 'runline', selection_side: 'home', model_version: 'nba-picks-v3.4.0',
    slate_date: '2026-12-31', start_time: `2026-12-31T00:${String(n % 60).padStart(2, '0')}:00Z`, game_id: `s${n}`,
    bet_score_components: {}, status: 'won', units: null, clv_points: null, locked_at: '2026-12-30T20:00:00Z', created_at: '2026-12-30T20:00:00Z',
    ...over,
  };
};
const m = (measure, over = {}) => row({ bet_score_components: { measure }, ...over });

describe('shadow tests (v3.4.0 / v3.2.0)', () => {
  it('grades each NBA signal on the side it named, turning the row around when that is the other side', () => {
    const t = buildShadowTests([
      m({ sig: { star: 'home', luck: 'away' } }),                       // our side home won: star won, luck lost
      m({ sig: { star: 'away', agree: 'away' } }, { status: 'lost' }),  // our side home lost: both away signals won
      m({ sig: { star: null } }),
    ]).nba_signals.nba;
    expect(t.star).toMatchObject({ won: 2, lost: 0 });
    expect(t.luck).toMatchObject({ won: 0, lost: 1 });
    expect(t.agree).toMatchObject({ won: 1, lost: 0 });
  });

  it('splits calls by whether the sharp book’s number agreed', () => {
    const t = buildShadowTests([
      m({ sharpEdge: 0.5 }), m({ sharpEdge: -1 }, { status: 'lost' }), m({ sharpEdge: 0 }),
      m({ sharpEdge: 0.5 }, { sport: 'nfl', tier: 'tier2' }),
    ]).sharp_line;
    expect(t.nba).toMatchObject({ leans_sharp_agrees: { won: 1 }, leans_sharp_disagrees: { lost: 1 }, leans_level: { won: 1 } });
    expect(t.nfl).toMatchObject({ picks_sharp_agrees: { won: 1 } });
  });

  it('tracks the old week-of-scores NBA total against the call', () => {
    const t = buildShadowTests([
      m({ line: 224.5, old: 230 }, { market_type: 'total', selection_side: 'over', tier: 'tier2' }),
      m({ line: 224.5, old: 230 }, { market_type: 'total', selection_side: 'under', status: 'lost' }),
    ]).recent_total.nba;
    expect(t).toMatchObject({ picks_agree: { won: 1, lost: 0 }, leans_disagree: { won: 0, lost: 1 } });
  });

  it('reads the sharp number as a move toward or away from the call', () => {
    expect(sharpExtra({ kind: 'total', side: 'over', line: 224.5, sharp: 226, book: 'pinnacle' })).toEqual({ sharp: 226, sharpEdge: 1.5, sharpBk: 'pinnacle' });
    expect(sharpExtra({ kind: 'total', side: 'under', line: 224.5, sharp: 226 }).sharpEdge).toBe(-1.5);
    expect(sharpExtra({ kind: 'total', side: 'over', line: 224.5, sharp: null })).toEqual({});
  });

  it('takes Pinnacle first, then the next sharp book that has a number', () => {
    expect(sharpLines([{ key: 'fanduel', spreadHome: -3, total: 44 }])).toBeNull();
    expect(sharpLines([{ key: 'circasports', spreadHome: -3.5, total: 44 }, { key: 'pinnacle', spreadHome: -4 }])).toEqual({ spreadHome: -4, total: 44, book: 'pinnacle' });
  });
});
