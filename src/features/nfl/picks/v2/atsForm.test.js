import { describe, it, expect } from 'vitest';
import { buildAtsTable, atsMatchup, fmtAts, ATS_PARAMS } from './atsForm.js';
import { gameContext, reviewSignals, SIGNAL_LABELS, NEXT_STEP } from './review.js';

const game = (week, home, away, hs, as, spreadHome, extra = {}) => ({ season: 2026, week, type: 'REG', date: `2026-09-${10 + week}`, home, away, homeScore: hs, awayScore: as, spreadHome, ...extra });

describe('the ATS table', () => {
  const games = [
    game(1, 'BUF', 'NYJ', 27, 10, -6.5),      // BUF wins and covers
    game(2, 'MIA', 'BUF', 20, 23, 3),         // BUF wins by 3 as a 3-point favourite: push
    game(3, 'BUF', 'NE', 21, 20, -7),         // BUF wins, does not cover
    game(4, 'BUF', 'KC', 17, 24, -1.5),       // BUF loses
    game(5, 'BUF', 'DAL', null, null, -3),    // not played
    game(1, 'KC', 'DEN', 30, 10, -4, { type: 'WC' }),   // not regular season
    { ...game(1, 'SF', 'SEA', 30, 10, -4), season: 2025 },
  ];
  const t = buildAtsTable({ games, asOf: { season: 2026 } });

  it('keeps the record against the spread apart from the actual record', () => {
    expect(t.BUF.games).toBe(4);
    expect(fmtAts(t.BUF.su)).toBe('3-1');
    expect(fmtAts(t.BUF.ats)).toBe('1-2-1');
    expect(t.BUF.suPct).toBe(0.75);
    expect(t.BUF.atsPct).toBe(0.375);            // a push counts half
    expect(t.BUF.gap).toBe(-0.375);
    expect(t.BUF.last5).toBe('WPLL');
    expect(t.BUF.avgLine).toBe(-4.5);
  });

  it('gives the other side of each game the opposite result', () => {
    expect(fmtAts(t.NYJ.ats)).toBe('0-1');
    expect(fmtAts(t.NE.ats)).toBe('1-0');
    expect(fmtAts(t.NE.su)).toBe('0-1');
    expect(fmtAts(t.MIA.ats)).toBe('0-0-1');
    expect(t.NE.avgCover).toBe(6);
  });

  it('counts only finished regular-season games of the season, before the week asked for', () => {
    expect(t.DAL).toBeUndefined();
    expect(t.DEN).toBeUndefined();
    expect(t.SF).toBeUndefined();
    expect(buildAtsTable({ games, asOf: { season: 2026, week: 3 } }).BUF.games).toBe(2);
  });
});

describe('the flags', () => {
  const row = (suPct, atsPct, games = 10) => ({ games, suPct, atsPct });
  const flags = (home, away) => atsMatchup({ home, away, homeTeam: 'HOM', awayTeam: 'AWY' }).flags;

  it('waits for five games each', () => {
    expect(flags(row(0.9, 0.2, 4), row(0.5, 0.5))).toEqual([]);
    expect(atsMatchup({ home: null, away: row(0.5, 0.5), homeTeam: 'HOM', awayTeam: 'AWY' }).flags).toEqual([]);
    expect(ATS_PARAMS.minGames).toBe(5);
  });

  it('names the better ATS record only when it is clearly better', () => {
    expect(flags(row(0.5, 0.7), row(0.5, 0.45))).toEqual([{ key: 'better', team: 'HOM' }]);
    expect(flags(row(0.5, 0.55), row(0.5, 0.45))).toEqual([]);
  });

  it('flags a cold team as the side to cover', () => {
    expect(flags(row(0.5, 0.5), row(0.4, 0.3))).toContainEqual({ key: 'cold', team: 'AWY' });
  });

  it('backs a winning team that has not covered', () => {
    expect(flags(row(0.8, 0.4), row(0.5, 0.5))).toContainEqual({ key: 'recordOverAts', team: 'HOM' });
  });

  it('goes against a losing team that has covered', () => {
    expect(flags(row(0.5, 0.5), row(0.3, 0.6))).toContainEqual({ key: 'recordOverAts', team: 'HOM' });
  });

  it('says nothing when the two teams point opposite ways', () => {
    const f = flags(row(0.8, 0.4), row(0.8, 0.4));
    expect(f.filter((x) => x.key === 'recordOverAts')).toEqual([]);
  });
});

describe('in the post-game review', () => {
  const g = {
    gameId: '401', week: 13, startTime: '2026-12-06T18:00:00Z',
    homeTeam: { abbrev: 'DET' }, awayTeam: { abbrev: 'IND' },
    market: { spreadHome: -6.5, total: 47 },
    ats: { home: {}, away: {}, flags: [{ key: 'recordOverAts', team: 'DET' }, { key: 'better', team: 'IND' }] },
  };

  it('saves the flags before kickoff and grades them against the closing spread', () => {
    const context = gameContext(g);
    expect(context.ats).toEqual([{ key: 'recordOverAts', team: 'DET' }, { key: 'better', team: 'IND' }]);
    const out = reviewSignals({ context, close: { spread_home: -7 }, final: { home: 30, away: 20 } });
    const by = Object.fromEntries(out.map((s) => [s.signal, s]));
    expect(by.ats_recordOverAts).toMatchObject({ team: 'DET', status: 'won', by: 3 });
    expect(by.ats_better).toMatchObject({ team: 'IND', status: 'lost', by: -3 });
  });

  it('has a label and a next step for each flag', () => {
    for (const k of ['ats_better', 'ats_cold', 'ats_recordOverAts']) {
      expect(SIGNAL_LABELS[k]).toBeTruthy();
      expect(NEXT_STEP[k]).toBeTruthy();
    }
  });

  it('is fine with a game saved before this existed', () => {
    expect(gameContext({ ...g, ats: null }).ats).toEqual([]);
  });
});
