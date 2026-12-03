import { describe, it, expect } from 'vitest';
import { storedSlug, parseStoredSlug, splitStoredBySport, isKnownStoredSlug, legacyNbaKey } from './followSlugs';

describe('followSlugs', () => {
  it('prefixes only NBA, and only once', () => {
    expect(storedSlug('nba', 'bos')).toBe('nba:bos');
    expect(storedSlug('nba', 'nba:bos')).toBe('nba:bos');
    expect(storedSlug('mlb', 'bos')).toBe('bos');
    expect(storedSlug('nfl', 'chiefs')).toBe('chiefs');
    expect(storedSlug('settings', 'nba:lal')).toBe('nba:lal');
  });

  it('reads a stored key back to its sport', () => {
    expect(parseStoredSlug('nba:bos')).toEqual({ sport: 'nba', slug: 'bos' });
    expect(parseStoredSlug('bos')).toEqual({ sport: 'mlb', slug: 'bos' });
    expect(parseStoredSlug('lal')).toEqual({ sport: 'nba', slug: 'lal' });
    expect(parseStoredSlug('duke-blue-devils')).toEqual({ sport: 'ncaam', slug: 'duke-blue-devils' });
    expect(parseStoredSlug('nba:nyy')).toBeNull();
    expect(parseStoredSlug('')).toBeNull();
  });

  it('accepts only real teams', () => {
    expect(isKnownStoredSlug('49ers')).toBe(true);
    expect(isKnownStoredSlug('nba:gsw')).toBe(true);
    expect(isKnownStoredSlug('<script>')).toBe(false);
  });

  it('splits without mixing the Celtics into baseball', () => {
    expect(splitStoredBySport(['nba:bos', 'bos', 'lal', 'nba:lal', 'chiefs', 'zzz']))
      .toEqual({ nfl: ['chiefs'], nba: ['bos', 'lal'], ncaam: [], mlb: ['bos'] });
  });

  it('finds the old bare key only where MLB has no such code', () => {
    expect(legacyNbaKey('nba:lal')).toBe('lal');
    expect(legacyNbaKey('nba:bos')).toBeNull();
    expect(legacyNbaKey('bos')).toBeNull();
  });
});
