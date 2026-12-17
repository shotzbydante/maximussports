import { describe, it, expect } from 'vitest';
import { unitsFor, gradeMoneyline, beatClose, indexGraded, gradeCall, buildMyRecord } from './myRecord.js';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const pick = (o) => ({ id: o.id, sport: 'nba', game_id: '1', pick_key: o.key, line_value: o.line ?? null, closing_line: o.close ?? null, away_team_slug: 'bos', home_team_slug: 'nyk', payload: null, created_at: o.at || '2026-12-15T00:00:00Z' });
const result = (id, status, away = 110, home = 104) => ({ pick_id: id, status, final_away_score: away, final_home_score: home, settled_at: '2026-12-16T08:00:00Z' });

describe('my record', () => {
  it('prices a win at the saved number, a loss at one unit', () => {
    expect(unitsFor('won', -110)).toBeCloseTo(0.909, 3);
    expect(unitsFor('won', 150)).toBe(1.5);
    expect(unitsFor('lost', -110)).toBe(-1);
    expect(unitsFor('push', -110)).toBe(0);
    expect(unitsFor('won', null)).toBeNull();
  });

  it('grades a moneyline from the score', () => {
    expect(gradeMoneyline('1-moneyline-away', { away: 3, home: 2 })).toBe('won');
    expect(gradeMoneyline('1-moneyline-home', { away: 3, home: 2 })).toBe('lost');
  });

  it('knows which way beats the close', () => {
    expect(beatClose('1-total-over', 'Over 220', 220, 222.5)).toBe(true);
    expect(beatClose('1-total-under', 'Under 220', 220, 222.5)).toBe(false);
    expect(beatClose('1-runline-away', 'PIT +6.5', 6.5, 5.5)).toBe(true);
    expect(beatClose('1-moneyline-home', 'NYK', null, null)).toBeNull();
    expect(beatClose('1-total-over', 'Over 220', 220, 220)).toBeNull();
  });

  it('uses the saved pick at the same line, else grades the line against the score', () => {
    const idx = indexGraded([pick({ id: 'a', key: '1-total-over', line: 215 })], [result('a', 'lost')]);
    // Same line: the saved grade.
    expect(gradeCall({ sport: 'nba', pick_key: '1-total-over', game_id: '1', label: 'Over 215', line: 215 }, idx).status).toBe('lost');
    // Another line: from the 214 final. Over 210.5 won.
    expect(gradeCall({ sport: 'nba', pick_key: '1-total-over', game_id: '1', label: 'Over 210.5', line: 210.5 }, idx).status).toBe('won');
    // No graded game yet.
    expect(gradeCall({ sport: 'nba', pick_key: '2-total-over', game_id: '2', label: 'Over 200', line: 200 }, idx).status).toBe('pending');
  });

  it('builds the slip and looked-at tallies, one entry per pick viewed', () => {
    const idx = indexGraded([pick({ id: 'a', key: '1-total-over', line: 210, close: 212 })], [result('a', 'won')]);
    const rec = buildMyRecord({
      now: NOW, idx,
      slip: [{ sport: 'nba', pick_key: '1-total-over', game_id: '1', snapshot: { label: 'Over 210', line: 210, price: -110 }, added_at: '2026-12-15T20:00:00Z' }],
      views: [
        { sport: 'nba', pick_key: '1-total-over', game_id: '1', selection_label: 'Over 210', recommended: true, first_viewed_at: '2026-12-15T18:00:00Z' },
        { sport: 'nba', pick_key: '1-total-over', game_id: '1', selection_label: 'Over 211', recommended: true, first_viewed_at: '2026-12-15T19:00:00Z' },
      ],
    });
    expect(rec.slip.tally.won).toBe(1);
    expect(rec.slip.units).toBeCloseTo(0.91, 2);
    expect(rec.slip.beatClose).toEqual({ beat: 1, of: 1 });
    expect(rec.looked.items).toHaveLength(1);
    expect(rec.looked.items[0].label).toBe('Over 210');
    expect(rec.bySport.nba.slip.won).toBe(1);
    expect(rec.empty).toBe(false);
  });
});

describe('my record weekly email', async () => {
  const { renderHTML, renderText, getSubject } = await import('../../src/emails/templates/myRecordWeekly.js');
  const { hasWeek } = await import('./myRecordWeekly.js');
  const record = {
    windowDays: 7, empty: false, bySport: {},
    slip: { tally: { won: 1, lost: 2, push: 0, pending: 0 }, units: -1.09, pricedCount: 3, beatClose: { beat: 1, of: 2 },
      items: [{ sport: 'nfl', pick_key: '1-total-over', label: 'Over 37.5', price: -108, status: 'lost', units: -1, away: 'PIT', home: 'JAX', score: { away: 13, home: 20 } }] },
    looked: { tally: { won: 0, lost: 0, push: 0, pending: 1 }, items: [] },
  };
  it('leads with the slip record and shows losses', () => {
    expect(getSubject(record)).toBe('Your slip went 1-2 this week (−1.1u)');
    expect(renderHTML({ record })).toContain('Over 37.5');
    expect(renderText({ record })).toContain('LOST: Over 37.5');
  });
  it('sends only when something was graded', () => {
    expect(hasWeek(record)).toBe(true);
    expect(hasWeek({ ...record, slip: { ...record.slip, tally: { won: 0, lost: 0, push: 0, pending: 2 } } })).toBe(false);
  });
});

describe('team logos', async () => {
  const { logoFor } = await import('./myRecord.js');
  it('uses the saved logo, the sport’s logo for a slug, or ESPN’s college logo by id', () => {
    expect(logoFor('nba', 'bos', 'https://x/y.png')).toBe('https://x/y.png');
    expect(logoFor('nfl', 'steelers')).toMatch(/teamlogos\/nfl\/500\/pit\.png$/);
    expect(logoFor('ncaam', 'ncaa-2348')).toBe('https://a.espncdn.com/i/teamlogos/ncaa/500/2348.png');
    expect(logoFor('nba', null)).toBeNull();
  });
});
