import { describe, expect, it } from 'vitest';
import { normalizeDays, normalizeStyle, palette, themeLabel } from './calledItStyle.js';
import { windowStart } from '../../../api/_lib/social/calledIt.js';

describe('Called It looks', () => {
  it('fills gaps and refuses unknown values', () => {
    expect(normalizeStyle({})).toEqual({ theme: 'midnight', mascot: '3d' });
    expect(normalizeStyle({ theme: 'nope', mascot: 'x' })).toEqual({ theme: 'midnight', mascot: '3d' });
    expect(normalizeStyle({ theme: '#0f766e', mascot: 'none' })).toEqual({ theme: '#0f766e', mascot: 'none' });
    expect(normalizeDays('7')).toBe(7);
    expect(normalizeDays(3)).toBe(1);
  });
  it('uses navy text on pale themes and light text on dark ones', () => {
    expect(palette('ice').light).toBe(true);
    expect(palette('dune').light).toBe(true);
    expect(palette('midnight').light).toBe(false);
    expect(palette('#ffffff').fg).toBe('#0b1b33');
    expect(palette('#111111').fg).toBe('#eaf2ff');
    expect(themeLabel('#0f766e')).toBe('Custom #0F766E');
  });
  it('a 7-day window starts six slates back', () => {
    expect(windowStart('2026-12-08', 7)).toBe('2026-12-02');
    expect(windowStart('2026-12-08', 1)).toBe('2026-12-08');
    expect(windowStart('2026-03-03', 7)).toBe('2026-02-25');
  });
});

describe('accent colours fit the background', () => {
  it('dune gets deep green records and a navy label, not pale green', () => {
    const p = palette('dune');
    expect(p.win).toContain('#166534');
    expect(p.units).toBe('#14532d');
    expect(p.kick).toBe('#0b1b33');
  });
  it('no green records on green, no orange "it." on red, no blue label on blue', () => {
    expect(palette('#15803d').win).not.toContain('#22c55e');
    expect(palette('#dc2626').it).not.toContain('#ff781f');
    expect(palette('#dc2626').win).not.toContain('#22c55e');
    expect(palette('#2563eb').kick).toBe('#dcecff');
    expect(palette('heat').it).toContain('#fcd34d');
  });
});
