/**
 * Looks for the "Called It" recap slides, shared by the slide renderer
 * (api/_lib/social/calledItSlides.js) and the Social queue's style picker.
 * All in Maximus Sports colours: navy #0b1b33, Metro blue #1668e3, the MAX
 * HEAT orange, Beige Dune #B7986C and the pale Andrea blue.
 */

export const THEMES = {
  midnight: { label: 'Midnight', swatch: '#0c2148', top: '#0c2148', bottom: '#071324', glowA: 'rgba(22,104,227,.34)', glowB: 'rgba(255,120,31,.16)' },
  blue: { label: 'Metro blue', swatch: '#1668e3', top: '#1668e3', bottom: '#0b3c8c', glowA: 'rgba(220,236,255,.30)', glowB: 'rgba(11,27,51,.35)' },
  heat: { label: 'Max Heat', swatch: '#c2410c', top: '#3a1206', bottom: '#120604', glowA: 'rgba(255,120,31,.42)', glowB: 'rgba(239,51,33,.28)' },
  dune: { label: 'Dune', swatch: '#B7986C', top: '#efe4d1', bottom: '#cdb38c', glowA: 'rgba(255,255,255,.28)', glowB: 'rgba(11,27,51,.22)' },
  ice: { label: 'Ice', swatch: '#dcecff', top: '#f6f8fc', bottom: '#dcecff', glowA: 'rgba(22,104,227,.18)', glowB: 'rgba(255,120,31,.12)' },
};
export const THEME_KEYS = Object.keys(THEMES);
export const DEFAULT_THEME = 'midnight';

export const MASCOTS = {
  '3d': { label: '3D mascot' },
  '2d': { label: 'Flat mascot' },
  none: { label: 'No mascot' },
};
export const MASCOT_KEYS = Object.keys(MASCOTS);

export const WINDOWS = {
  1: { label: 'Last night', short: '1 day' },
  7: { label: 'Last 7 days', short: '7 days' },
};
export const WINDOW_DAYS = [1, 7];

const HEX = /^#[0-9a-fA-F]{6}$/;

export const isTheme = (v) => typeof v === 'string' && (THEME_KEYS.includes(v) || HEX.test(v));

/** A valid look, filling gaps with the defaults. */
export function normalizeStyle(s = {}) {
  return {
    theme: isTheme(s?.theme) ? s.theme : DEFAULT_THEME,
    mascot: MASCOT_KEYS.includes(s?.mascot) ? s.mascot : '3d',
  };
}

export const normalizeDays = (d) => (Number(d) === 7 ? 7 : 1);

export function themeLabel(theme) {
  return THEMES[theme]?.label ?? (HEX.test(String(theme)) ? `Custom ${String(theme).toUpperCase()}` : THEMES[DEFAULT_THEME].label);
}

export function themeSwatch(theme) {
  return THEMES[theme]?.swatch ?? (HEX.test(String(theme)) ? theme : THEMES[DEFAULT_THEME].swatch);
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * The colours a slide is drawn with. `light` means a pale background: navy
 * text and the navy wordmark. A custom colour gets whichever text reads
 * better on it.
 */
export function palette(theme) {
  const t = THEMES[theme] ?? (HEX.test(String(theme)) ? { top: theme, bottom: shade(theme, -0.42), glowA: 'rgba(255,255,255,.18)', glowB: 'rgba(255,120,31,.16)' } : THEMES[DEFAULT_THEME]);
  const light = luminance(t.top) > 0.36;
  return {
    ...t,
    light,
    fg: light ? '#0b1b33' : '#eaf2ff',
    muted: light ? '#3b4d68' : '#c4d3ea',
    soft: light ? '#5d6f8a' : '#9db2d3',
    cold: light ? '#0f52bd' : '#38bdf8',
    lines: light ? '#0b1b33' : '#ffffff',
    grain: light ? 'rgba(11,27,51,.03)' : 'rgba(255,255,255,.018)',
  };
}
