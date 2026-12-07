import { describe, it, expect } from 'vitest';
import { parseCalled, pickName, lockedText } from './calledPick';

describe('parseCalled', () => {
  it('reads a game id and market', () => {
    expect(parseCalled('401873097-runline')).toEqual({ gameId: '401873097', market: 'runline' });
    expect(parseCalled(' 401873097-TOTAL ')).toEqual({ gameId: '401873097', market: 'total' });
  });
  it('ignores anything else', () => {
    expect(parseCalled(null)).toBeNull();
    expect(parseCalled('browns')).toBeNull();
    expect(parseCalled('401873097-spread')).toBeNull();
  });
});

describe('pickName', () => {
  const base = { awayTeam: 'bengals', homeTeam: 'browns', awayAbbrev: 'CIN', homeAbbrev: 'CLE' };
  it('names the team on a spread', () => {
    expect(pickName({ ...base, market: 'runline', side: 'home', line: 7 })).toBe('Browns +7');
    expect(pickName({ ...base, market: 'runline', side: 'away', line: -7 })).toBe('Bengals -7');
  });
  it('uses the label on a total', () => {
    expect(pickName({ ...base, market: 'total', side: 'under', line: 42, label: 'Under 42' })).toBe('Under 42');
  });
});

describe('lockedText', () => {
  it('reads in Pacific time', () => {
    expect(lockedText('2026-12-04T17:00:19.414Z')).toBe('Fri, Dec 4, 9 AM PT');
  });
});
