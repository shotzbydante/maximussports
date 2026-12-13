import { describe, it, expect } from 'vitest';
import { parlayPrice, pickLine } from './slipFormat.js';

describe('parlayPrice', () => {
  it('combines American prices the way a sportsbook does', () => {
    expect(parlayPrice([{ price: -115 }, { price: -112 }, { price: -105 }])).toBe('+591');
    expect(parlayPrice([{ price: -110 }, { price: -110 }])).toBe('+264');
    expect(parlayPrice([{ price: 150 }, { price: -200 }])).toBe('+275');
  });
  it('is null for one pick or a pick with no price', () => {
    expect(parlayPrice([{ price: -110 }])).toBeNull();
    expect(parlayPrice([{ price: -110 }, { price: null }])).toBeNull();
  });
  it('can come out as a minus price', () => {
    expect(parlayPrice([{ price: -500 }, { price: -400 }])).toBe('-200');
  });
});

describe('pickLine', () => {
  it('puts the price in brackets after the pick', () => {
    expect(pickLine({ label: 'Over 37.5', price: -108 })).toBe('Over 37.5 (-108)');
    expect(pickLine({ label: 'Bills -2.5' })).toBe('Bills -2.5');
  });
});
