import { describe, expect, it } from 'vitest';
import { normalizeDays, normalizeStyle, palette, themeLabel } from './calledItStyle.js';
import { windowStart } from '../../../api/_lib/social/calledIt.js';

describe('Called It looks', () => {
  it('fills gaps and refuses unknown values', () => {
    expect(normalizeStyle({})).toEqual({ theme: 'midnight', mascot: '3d', ink: 'auto' });
    expect(normalizeStyle({ theme: 'nope', mascot: 'x' })).toEqual({ theme: 'midnight', mascot: '3d', ink: 'auto' });
    expect(normalizeStyle({ theme: '#0f766e', mascot: 'none' })).toEqual({ theme: '#0f766e', mascot: 'none', ink: 'auto' });
    expect(normalizeDays('7')).toBe(7);
    expect(normalizeDays(3)).toBe(3);
    expect(normalizeDays(5)).toBe(5);
    expect(normalizeDays(8)).toBe(1);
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

describe('text colour (ink)', () => {
  it('defaults to paired and keeps valid picks', async () => {
    const { normalizeStyle } = await import('./calledItStyle.js');
    expect(normalizeStyle({}).ink).toBe('auto');
    expect(normalizeStyle({ ink: 'gold' }).ink).toBe('gold');
    expect(normalizeStyle({ ink: '#e11d48' }).ink).toBe('#e11d48');
    expect(normalizeStyle({ ink: 'nope' }).ink).toBe('auto');
  });
  it('a chosen ink drives the records, units and frame', async () => {
    const { palette } = await import('./calledItStyle.js');
    const p = palette('dune', 'navy');
    expect(p.units).toBe('#0b1b33');
    expect(p.win).toContain('#0b1b33');
    expect(p.frame).toBe('#0b1b33');
  });
  it('Dune has no bright green anywhere by default', async () => {
    const { palette } = await import('./calledItStyle.js');
    const p = palette('dune');
    for (const v of [p.win, p.units, p.hit, p.frame]) expect(v).not.toMatch(/#22c55e|#4ade80|#86efac/);
  });
  it('offers only text colours that read on the background', async () => {
    const { inkOptions, inkIsFaint } = await import('./calledItStyle.js');
    expect(inkOptions('dune')).toContain('navy');
    expect(inkOptions('dune')).not.toContain('mint');
    expect(inkOptions('midnight')).toContain('gold');
    expect(inkOptions('midnight')).not.toContain('navy');
    expect(inkIsFaint('dune', 'white')).toBe(true);
  });
});

describe('daily grid', () => {
  it('falls back to alternating Midnight and Paper by day, NBA and college hoops opposite', async () => {
    const { rotationTheme, resolveDailyStyle, normalizeWindow, nextGround, groundOf } = await import('./calledItStyle.js');
    let prev = null;
    for (let d = 1; d <= 28; d++) {
      const day = `2026-12-${String(d).padStart(2, '0')}`;
      const [nba, ncaam] = ['nba', 'ncaam'].map((s) => rotationTheme(s, day));
      expect(['midnight', 'paper']).toContain(nba);
      expect(nba).not.toBe(ncaam);
      if (prev) expect(nba).not.toBe(prev);
      prev = nba;
    }
    expect(nextGround('midnight')).toBe('paper');
    expect(nextGround('heat')).toBe('paper');
    expect(nextGround('dune')).toBe('midnight');
    expect(nextGround('paper')).toBe('midnight');
    expect(groundOf('ice')).toBe('light');
    expect(resolveDailyStyle({ theme: 'rotate', mascot: '2d', ink: 'gold' }, 'nba', '2026-12-09')).toEqual({ theme: rotationTheme('nba', '2026-12-09'), mascot: '2d', ink: 'auto' });
    expect(resolveDailyStyle({ theme: 'heat' }, 'nba', '2026-12-09').theme).toBe('heat');
    expect(normalizeWindow('auto')).toBe('auto');
    expect(normalizeWindow('3')).toBe(3);
  });
  it('keeps Paper a light ground with navy text', () => {
    const p = palette('paper');
    expect(p.light).toBe(true);
    expect(p.fg).toBe('#0b1b33');
    expect(normalizeStyle({ theme: 'paper' }).theme).toBe('paper');
  });
});

describe('recap cadence', () => {
  it('cleans weekday lists and names the presets', async () => {
    const { cadenceOf, cadenceSpan, normalizeWeekdays } = await import('./calledItStyle.js');
    expect(normalizeWeekdays([4, 1, 1, 9])).toEqual([1, 4]);
    expect(normalizeWeekdays([0, 1, 2, 3, 4, 5, 6])).toBeNull();
    expect(normalizeWeekdays(null)).toBeNull();
    expect(cadenceOf([1, 4])).toBe('mon_thu');
    expect(cadenceOf(null)).toBe('daily');
    expect(cadenceOf([2, 5])).toBe('custom');
    expect(cadenceSpan([1, 4], 1)).toBe(4);
    expect(cadenceSpan([1, 4], 4)).toBe(3);
    expect(cadenceSpan([1], 1)).toBe(7);
    expect(cadenceSpan(null, 3)).toBe(1);
  });
});
