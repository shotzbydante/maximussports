import { describe, it, expect } from 'vitest';
import { countsText, shortName, namesText, hasAbsence, ago } from './injuryText.js';

describe('injury wording', () => {
  const s = { out: 2, doubtful: 0, questionable: 1, dayToDay: 0, gameWeek: 3, players: [{ name: 'LeBron James' }, { name: 'Austin Reaves' }, { name: 'Nene' }] };
  it('counts in order of severity', () => {
    expect(countsText(s)).toBe('2 out, 1 questionable');
    expect(countsText({ out: 0, doubtful: 0, questionable: 0, dayToDay: 0 })).toBe('');
  });
  it('shortens names and says how many more', () => {
    expect(shortName('LeBron James')).toBe('L. James');
    expect(shortName('Nene')).toBe('Nene');
    expect(shortName('Jaren Jackson Jr.')).toBe('J. Jackson Jr.');
    expect(namesText(s)).toBe('L. James, A. Reaves +1');
  });
  it('warns only for out or doubtful', () => {
    expect(hasAbsence(s)).toBe(true);
    expect(hasAbsence({ out: 0, doubtful: 0, questionable: 2 })).toBe(false);
  });
  it('writes a relative time', () => {
    const now = Date.parse('2026-12-15T18:00:00Z');
    expect(ago('2026-12-15T15:00:00Z', now)).toBe('3h ago');
    expect(ago('2026-12-13T15:00:00Z', now)).toBe('2d ago');
  });
});
