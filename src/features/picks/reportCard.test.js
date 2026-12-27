import { describe, it, expect } from 'vitest';
import { SIGNALS } from './signals.js';
import { PUBLIC_SIGNAL_NAMES, summarize, buildReportCard, recordText, unitsText } from './reportCard.js';

const row = (o) => ({ sport: 'ncaam', tier: 'tier1', status: 'won', units: 0.91, clv_points: null, slate_date: '2026-12-10', game_id: String(Math.random()), market_type: 'total', selection_side: 'over', locked_at: null, created_at: '2026-12-10T00:00:00Z', ...o });

describe('report card', () => {
  it('names every signal in public, without saying how it is found', () => {
    for (const key of Object.keys(SIGNALS).filter((k) => !SIGNALS[k].held)) expect(PUBLIC_SIGNAL_NAMES[key]).toBeTruthy();
    expect(Object.values(PUBLIC_SIGNAL_NAMES).join(' ')).not.toMatch(/wind|mph|\d|point|projection|market|better than/i);
  });

  it('adds up record, units and closing-line moves', () => {
    const sum = summarize([row({}), row({ status: 'lost', units: -1, clv_points: -0.5 }), row({ clv_points: 1 }), row({ clv_points: 0 })]);
    expect(sum.record).toEqual({ won: 3, lost: 1, push: 0 });
    expect(sum.units).toBe(1.7);
    expect(sum.close).toMatchObject({ picks: 3, beat: 1, moved: 2 });
  });

  it('keeps leans apart from recommended picks and drops older engines', () => {
    const card = buildReportCard([row({}), row({ tier: 'lean', status: 'lost', units: -1 }), row({ slate_date: '2026-11-01' })], { now: new Date('2026-12-17T00:00:00Z') });
    expect(card.sports.ncaam.season.record).toEqual({ won: 1, lost: 0, push: 0 });
    expect(card.sports.ncaam.leans.record).toEqual({ won: 0, lost: 1, push: 0 });
    expect(card.sports.ncaam.last30.picks).toBe(1);
  });

  it('shows each signal under its public name, benched or active', () => {
    const signals = { nfl_wind_under: { sport: 'nfl', record: { won: 3, lost: 1, push: 0 }, winRate: 0.75, units: 1.7, last: { n: 4, won: 3, lost: 1 }, window: 50, probation: false }, ncaam_total: { sport: 'ncaam', record: { won: 0, lost: 0, push: 0 } } };
    const card = buildReportCard([], { signals });
    expect(card.signals).toHaveLength(1);
    expect(card.signals[0]).toMatchObject({ name: 'NFL weather unders', benched: false });
  });

  it('writes records and units', () => {
    expect(recordText({ won: 5, lost: 11, push: 1 })).toBe('5-11-1');
    expect(unitsText(-6.4)).toBe('−6.4u');
    expect(unitsText(32)).toBe('+32.0u');
  });
});
