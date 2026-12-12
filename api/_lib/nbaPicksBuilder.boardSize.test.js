import { describe, it, expect } from 'vitest';
import { boardSize } from './nbaPicksBuilder.js';

describe('boardSize', () => {
  it('counts headline categories', () => {
    expect(boardSize({ categories: { pickEms: [1], ats: [1, 2], leans: [], totals: [] } })).toBe(3);
  });
  it('counts a v3 slate with no recommended picks but a full slate of leans', () => {
    expect(boardSize({ categories: { pickEms: [], ats: [], leans: [], totals: [] }, fullSlatePicks: [1, 2, 3] })).toBe(3);
  });
  it('is 0 for an empty or missing board', () => {
    expect(boardSize(null)).toBe(0);
    expect(boardSize({ categories: {} })).toBe(0);
  });
});
