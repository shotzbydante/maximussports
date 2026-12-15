import { describe, expect, it } from 'vitest';
import { localDate, parseLocalDateTime, todayAt } from './clock.js';
import { lineupNeeds } from './job.js';
import { open, seal } from './seal.js';
import { xLength } from './x.js';

const env = { SOCIAL_SEAL_KEY: 'a-test-key-that-is-long-enough-1234' };

describe('seal', () => {
  it('round-trips and refuses another key', () => {
    const s = seal('refresh-token-value', env);
    expect(s).toMatch(/^v1\./);
    expect(open(s, env)).toBe('refresh-token-value');
    expect(open(s, { SOCIAL_SEAL_KEY: 'another-key-that-is-long-enough-9876' })).toBeNull();
    expect(seal('x', {})).toBeNull();
  });
});

describe('clock', () => {
  it('reads wall-clock times in Pacific across DST', () => {
    expect(parseLocalDateTime('2026-12-09T10:00', 'America/Los_Angeles').toISOString()).toBe('2026-12-09T18:00:00.000Z');
    expect(parseLocalDateTime('2026-07-09T10:00', 'America/Los_Angeles').toISOString()).toBe('2026-07-09T17:00:00.000Z');
    expect(localDate(new Date('2026-12-09T07:00:00Z'), 'America/Los_Angeles', -1)).toBe('2026-12-07');
  });
});

describe('lineupNeeds on a cadence', () => {
  const twice = { time_zone: 'America/Los_Angeles', daily: { nba: { enabled: true, hour: 5, minute: 0, days: 'auto', weekdays: [1, 4] }, ncaam: { enabled: true, hour: 6, minute: 0, days: 'auto', weekdays: [1, 4] }, nfl: { enabled: false, hour: 9, minute: 0, days: 'auto' } } };
  it('draws nothing for a twice-weekly sport on its off days', () => {
    const tue = new Date('2026-12-15T11:00:00Z'); // Tue 3 AM PT
    expect(lineupNeeds({ now: tue, settings: twice, made: new Set() }).map((n) => n.sport)).toEqual(['nfl']);
  });
  it('covers every slate since the previous posting day', () => {
    const mon = new Date('2026-12-14T11:00:00Z'); // Mon 3 AM PT: Thu-Sun
    const thu = new Date('2026-12-17T11:00:00Z'); // Thu 3 AM PT: Mon-Wed
    expect(lineupNeeds({ now: mon, settings: twice, made: new Set() }).find((n) => n.sport === 'nba')).toMatchObject({ slateDate: '2026-12-13', days: 4 });
    expect(lineupNeeds({ now: thu, settings: twice, made: new Set() }).find((n) => n.sport === 'ncaam')).toMatchObject({ slateDate: '2026-12-16', days: 3 });
    // An every-day sport keeps its own window.
    expect(lineupNeeds({ now: mon, settings: twice, made: new Set() }).find((n) => n.sport === 'nfl').days).toBe('auto');
  });
});

describe('lineupNeeds', () => {
  const settings = { time_zone: 'America/Los_Angeles', daily: { nba: { enabled: true, hour: 10, minute: 0 }, ncaam: { enabled: false, hour: 11, minute: 30 }, nfl: { enabled: true, hour: 9, minute: 0 } } };

  it('waits until 3 AM Pacific', () => {
    expect(lineupNeeds({ now: new Date('2026-12-09T10:00:00Z'), settings, made: new Set() })).toEqual([]);
  });

  it('schedules sports that are on, drafts the rest, and skips ones already made', () => {
    const now = new Date('2026-12-09T12:00:00Z'); // 4 AM PT
    const needs = lineupNeeds({ now, settings, made: new Set(['nfl|2026-12-08']) });
    expect(needs.map((x) => x.sport)).toEqual(['nba', 'ncaam']);
    const nba = needs.find((x) => x.sport === 'nba');
    expect(nba.slateDate).toBe('2026-12-08');
    expect(nba.schedule).toBe(true);
    expect(nba.slot.toISOString()).toBe(todayAt(now, 10, 0, 'America/Los_Angeles').toISOString());
    expect(needs.find((x) => x.sport === 'ncaam').schedule).toBe(false);
  });

  it('drafts instead of scheduling when the slot has passed', () => {
    const needs = lineupNeeds({ now: new Date('2026-12-09T19:00:00Z'), settings, made: new Set() }); // 11 AM PT
    expect(needs.find((x) => x.sport === 'nba').schedule).toBe(false);
  });
});

describe('xLength', () => {
  it('counts links as 23', () => {
    expect(xLength('hi https://maximussports.ai/nba/insights?utm_source=x&a=b')).toBe(3 + 23);
  });
});

describe('sealKeyState', () => {
  it('says missing, short or ok without revealing the key', async () => {
    const { sealKeyState } = await import('./seal.js');
    expect(sealKeyState({})).toBe('missing');
    expect(sealKeyState({ SOCIAL_SEAL_KEY: '  short-key  ' })).toBe('short');
    expect(sealKeyState({ SOCIAL_SEAL_KEY: 'a-test-key-that-is-long-enough-1234' })).toBe('ok');
  });
});
