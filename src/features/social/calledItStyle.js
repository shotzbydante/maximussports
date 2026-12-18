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
  // The grid's light ground: a warm paper that sits beside Midnight without fighting it.
  paper: { label: 'Paper', swatch: '#f3efe6', top: '#f8f5ef', bottom: '#ebe5d9', glowA: 'rgba(255,255,255,.55)', glowB: 'rgba(183,152,108,.18)' },
};

/**
 * The grid system (Dec 2026). Daily posts sit on one of two grounds, dark
 * (Midnight) or light (Paper), and each post takes the opposite ground of the
 * post before it. On a three-wide Instagram grid that alternation lands as a
 * checkerboard, whatever the number of posts a day. MAX HEAT keeps the Heat
 * ground as the weekly anchor tile. Sport is told by one accent colour.
 */
export const GROUNDS = { dark: 'midnight', light: 'paper' };
export const groundOf = (theme) => (theme === 'paper' || theme === 'ice' || theme === 'dune' ? 'light' : 'dark');
export const nextGround = (prevTheme) => (prevTheme && groundOf(prevTheme) === 'dark' ? GROUNDS.light : GROUNDS.dark);
/**
 * The Public Proof marks (Dec 2026 design system, public/brand/proof/):
 *   seal    detailed ring seal, 220px and up: end cards
 *   receipt horizontal "GRADED IN PUBLIC" stamp: the Called It cover
 *   avatar  text-free face in the accent ring, 48-160px: the tease, watermarks
 * Each comes per sport and per tone (dark or light ground).
 */
export const proofFile = (role, sport, light) => {
  const key = SPORT_MARKS[sport]?.proof ?? 'nba';
  // The refreshed V2 pack replaced only the NBA and college seals; their
  // receipt and avatar files still carry the old face. Until V2 versions of
  // those exist, every badge for those sports is the V2 seal, so one post
  // never shows two faces. NFL's pack was not refreshed and stays as is.
  const r = SEAL_ONLY.has(key) ? 'seal' : role;
  return `proof/${r}_${key}_${light ? 'light' : 'dark'}.webp`;
};
const SEAL_ONLY = new Set(['nba', 'college']);
export const SPORT_MARKS = {
  // One source of truth for the sport accent: the tag and the proof marks (public/brand/proof/) share it.
  nba: { label: 'NBA', color: '#327BFF', ink: '#ffffff', proof: 'nba' },
  ncaam: { label: 'College hoops', color: '#FF741E', ink: '#0A1B35', proof: 'college' },
  nfl: { label: 'NFL', color: '#FFC229', ink: '#0A1B35', proof: 'nfl' },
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
  3: { label: 'Last 3 days', short: '3 days' },
  7: { label: 'Last 7 days', short: '7 days' },
};
export const WINDOW_DAYS = [1, 3, 7];
/** Daily recaps can stretch: yesterday, or up to 3 days back when one night is too thin to celebrate. */
export const AUTO_WINDOW = 'auto';
export const AUTO_SPANS = [1, 2, 3];

/**
 * How often a sport's recap goes to the feed (content plan, Dec 14 2026):
 * receipts are proof, not reach, so the default is twice a week, and the
 * window stretches back to the previous posting day. null = every day.
 */
export const CADENCES = {
  daily: { label: 'Every day', weekdays: null },
  mon_thu: { label: 'Mon + Thu', weekdays: [1, 4] },
  weekly: { label: 'Mondays', weekdays: [1] },
};
export const CADENCE_KEYS = Object.keys(CADENCES);
/** A saved weekday list, cleaned: null (every day) or 1 to 6 distinct days, Sunday 0. */
export function normalizeWeekdays(w) {
  if (!Array.isArray(w)) return null;
  const days = [...new Set(w.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  return days.length && days.length < 7 ? days : null;
}
export const cadenceOf = (weekdays) => CADENCE_KEYS.find((k) => JSON.stringify(CADENCES[k].weekdays) === JSON.stringify(normalizeWeekdays(weekdays))) ?? 'custom';
/**
 * Slates a recap posted on `weekday` covers: back to the previous posting
 * day (Mon after Thu = 4, Thu after Mon = 3, weekly = 7). Every day = 1. Pure.
 */
export function cadenceSpan(weekdays, weekday) {
  const days = normalizeWeekdays(weekdays);
  if (!days) return 1;
  const before = days.filter((d) => d < weekday);
  const prev = before.length ? before[before.length - 1] : days[days.length - 1] - 7;
  return Math.min(7, Math.max(1, weekday - prev));
}

const HEX = /^#[0-9a-fA-F]{6}$/;

export const isTheme = (v) => typeof v === 'string' && (THEME_KEYS.includes(v) || HEX.test(v));

/**
 * Text colours for the records, wins and units. 'auto' pairs one with the
 * background; a preset or any hex overrides it.
 */
export const INKS = {
  forest: { label: 'Forest', hex: '#166534' },
  navy: { label: 'Navy', hex: '#0b1b33' },
  burnt: { label: 'Burnt orange', hex: '#c2410c' },
  metro: { label: 'Metro blue', hex: '#0f52bd' },
  mint: { label: 'Mint', hex: '#4ade80' },
  gold: { label: 'Gold', hex: '#fcd34d' },
  heat: { label: 'Heat orange', hex: '#ff8a3d' },
  sky: { label: 'Sky', hex: '#7dd3fc' },
  white: { label: 'White', hex: '#ffffff' },
};
export const INK_KEYS = Object.keys(INKS);
export const isInk = (v) => v === 'auto' || INK_KEYS.includes(v) || (typeof v === 'string' && HEX.test(v));
export const inkHex = (ink) => INKS[ink]?.hex ?? (HEX.test(String(ink)) ? ink : null);
export function inkLabel(ink) {
  if (!ink || ink === 'auto') return 'Paired';
  return INKS[ink]?.label ?? `Custom ${String(ink).toUpperCase()}`;
}

/** A valid look, filling gaps with the defaults. */
export function normalizeStyle(s = {}) {
  return {
    theme: isTheme(s?.theme) ? s.theme : DEFAULT_THEME,
    mascot: MASCOT_KEYS.includes(s?.mascot) ? s.mascot : '3d',
    ink: isInk(s?.ink) ? s.ink : 'auto',
  };
}

export const normalizeDays = (d) => (Number.isInteger(Number(d)) && Number(d) >= 1 && Number(d) <= 7 ? Number(d) : 1);
/** A daily setting's window: 'auto' or a fixed span. */
export const normalizeWindow = (d) => (d === AUTO_WINDOW ? AUTO_WINDOW : normalizeDays(d));

/**
 * Daily colour rotation. Each sport starts at its own place in the cycle and
 * moves one step a day, so two sports never share a colour on the same day and
 * a sport never repeats yesterday's colour: the grid stays mixed.
 */
/**
 * 'rotate' is the daily setting (the stored value predates the grid system).
 * It now means the grid: the opposite ground of the previous Instagram post,
 * resolved in the engine (store.js gridLook). resolveDailyStyle keeps the old
 * calendar cycle only as the fallback when there is no previous post.
 */
export const ROTATE = 'rotate';
// Ordered so the two sports posting on one day always pair a dark and a pale look.
const ROTATION = ['midnight', 'paper'];
const ROTATION_OFFSET = { nba: 0, ncaam: 1, nfl: 0 };
export function dayNumber(slateDate) {
  return Math.floor(Date.parse(`${slateDate}T12:00:00Z`) / 86_400_000);
}
export function rotationTheme(sport, slateDate, shift = 0) {
  const i = dayNumber(slateDate) + (ROTATION_OFFSET[sport] ?? 1) + shift;
  return ROTATION[((i % ROTATION.length) + ROTATION.length) % ROTATION.length];
}
/** A daily look with 'rotate' resolved for one slate. */
export function resolveDailyStyle(style, sport, slateDate, shift = 0) {
  const theme = style?.theme === ROTATE ? rotationTheme(sport, slateDate, shift) : style?.theme;
  // A rotating background takes its paired text colour, so every day reads well.
  const ink = style?.theme === ROTATE ? 'auto' : style?.ink;
  return normalizeStyle({ ...style, theme, ink });
}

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

function hsl(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: sat, l };
}

function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** The background colours a slide is drawn on (top and bottom of its gradient). */
function ground(theme) {
  const t = THEMES[theme] ?? (HEX.test(String(theme)) ? { top: theme, bottom: shade(theme, -0.42) } : THEMES[DEFAULT_THEME]);
  return [t.top, t.bottom];
}

/** The preset text colours that read well on this background (contrast 3:1 or better on both ends). */
export function inkOptions(theme) {
  const [top, bottom] = ground(theme);
  return INK_KEYS.filter((k) => Math.min(contrast(INKS[k].hex, top), contrast(INKS[k].hex, bottom)) >= 3);
}

/** True when a text colour is hard to read on the background (under 3:1 somewhere). */
export function inkIsFaint(theme, ink) {
  const hex = inkHex(ink);
  if (!hex) return false;
  const [top, bottom] = ground(theme);
  return Math.min(contrast(hex, top), contrast(hex, bottom)) < 3;
}

const grad = (a, b, c) => `linear-gradient(180deg, ${a} 5%, ${b} 55%, ${c} 100%)`;

/**
 * Accent sets that sit well on each background. "win" draws the big records
 * and wins, "it" the orange "it." and headline accents, "kick" the small
 * coloured label. Each is checked against the background it lands on.
 */
const ACCENTS = {
  dark: {
    win: grad('#86efac', '#22c55e', '#15803d'), winGlow: 'rgba(34,197,94,.35)', units: '#4ade80',
    it: grad('#ffc24a', '#ff781f', '#ef3321'), itGlow: 'rgba(239,51,33,.5)', kick: '#38bdf8', hot: '#ff9a3d', chip: '#ffb469',
  },
  light: {
    // Deep, solid greens and oranges: pale gradients wash out on cream and ice.
    win: grad('#15803d', '#166534', '#14532d'), winGlow: 'rgba(20,83,45,.18)', units: '#166534',
    it: grad('#f97316', '#ea580c', '#c2410c'), itGlow: 'rgba(194,65,12,.25)', kick: '#0f52bd', hot: '#c2410c', chip: '#c2410c',
  },
};

/** Named themes that need a hand-tuned twist on the dark or light set. */
const TUNED = {
  // On Metro blue a sky-blue label vanishes and mint reads better than deep green.
  blue: { kick: '#dcecff', win: grad('#d9f99d', '#86efac', '#4ade80'), units: '#bbf7d0', winGlow: 'rgba(15,23,42,.35)' },
  // On Max Heat the orange "it." melts into the background: gold instead.
  heat: { it: grad('#fff3c4', '#fcd34d', '#f59e0b'), itGlow: 'rgba(245,158,11,.45)', hot: '#fcd34d', chip: '#fde68a', kick: '#fdba74' },
  // Dune is warm: navy label, forest-green records, burnt orange.
  dune: { kick: '#0b1b33', win: grad('#166534', '#14532d', '#0f3d22'), units: '#14532d', it: grad('#ea580c', '#c2410c', '#9a3412') },
};

/**
 * The colours a slide is drawn with. `light` means a pale background: navy
 * text and the navy wordmark. A custom colour gets whichever text reads
 * better on it, and accents that do not share its hue (no green records on a
 * green background, no orange "it." on orange, no blue label on blue).
 */
export function palette(theme, ink = 'auto') {
  const named = THEMES[theme] ? theme : null;
  const t = THEMES[theme] ?? (HEX.test(String(theme)) ? { top: theme, bottom: shade(theme, -0.42), glowA: 'rgba(255,255,255,.18)', glowB: 'rgba(255,120,31,.16)' } : THEMES[DEFAULT_THEME]);
  const light = luminance(t.top) > 0.36;
  let accents = { ...(light ? ACCENTS.light : ACCENTS.dark) };
  if (named) {
    accents = { ...accents, ...(TUNED[named] ?? {}) };
  } else {
    const { h, s, l } = hsl(t.top);
    const vivid = s > 0.35 && l > 0.12 && l < 0.85;
    if (vivid && h >= 70 && h <= 185) {
      // Green or teal: records in gold (dark) or navy (light).
      accents = { ...accents, ...(light
        ? { win: grad('#1668e3', '#0f52bd', '#0b1b33'), units: '#0b1b33', winGlow: 'rgba(11,27,51,.2)' }
        : { win: grad('#fff3c4', '#fcd34d', '#f59e0b'), units: '#fde68a', winGlow: 'rgba(245,158,11,.35)' }) };
    }
    if (vivid && (h < 45 || h > 330)) {
      // Red, orange or pink: "it." in gold (dark) or Metro blue (light).
      accents = { ...accents, ...(light
        ? { it: grad('#1668e3', '#0f52bd', '#0b3c8c'), itGlow: 'rgba(22,104,227,.25)', hot: '#0f52bd', chip: '#0f52bd' }
        : {
          it: grad('#fff3c4', '#fcd34d', '#f59e0b'), itGlow: 'rgba(245,158,11,.45)', hot: '#fcd34d', chip: '#fde68a',
          // Green on red reads as a holiday card: white-to-mint records instead.
          win: grad('#ffffff', '#f0fdf4', '#bbf7d0'), units: '#dcfce7', winGlow: 'rgba(0,0,0,.3)',
        }) };
    }
    if (vivid && h > 185 && h < 260) accents.kick = light ? '#0b1b33' : '#dcecff';
  }
  const chosen = inkHex(ink);
  if (chosen) {
    // One flat-ish colour with a slight sheen, so any pick reads as chosen.
    accents = { ...accents, win: grad(shade(chosen, 0.18), chosen, shade(chosen, -0.18)), units: chosen, winGlow: light ? 'rgba(11,27,51,.16)' : 'rgba(0,0,0,.3)' };
  }
  // The tick and the spotlight frame follow the record colour on pale
  // backgrounds; bright green on sand or ice looked washed out.
  const hitBase = chosen ?? (light ? accents.units : '#22c55e');
  const hit = luminance(hitBase) > 0.6 ? '#15803d' : hitBase;
  return {
    ...t,
    ...accents,
    hit: `linear-gradient(135deg, ${shade(hit, 0.15)}, ${shade(hit, -0.2)})`,
    frame: hit,
    light,
    fg: light ? '#0b1b33' : '#eaf2ff',
    muted: light ? '#3b4d68' : '#c4d3ea',
    soft: light ? '#334155' : '#9db2d3',
    cold: accents.kick,
    lines: light ? '#0b1b33' : '#ffffff',
    grain: light ? 'rgba(11,27,51,.03)' : 'rgba(255,255,255,.018)',
  };
}

// ── Formats (queue tabs) ───────────────────────────────────────────────────

/**
 * The kinds of post the queue makes. `shift` moves a format along the colour
 * cycle, so a sport's tease, same-night result and morning recap never share
 * a colour on one day.
 */
export const FORMATS = {
  called_it: { label: 'Called It', shift: 0 },
  tease: { label: 'Tonight\'s top play', shift: 1 },
  night: { label: 'Final tonight', shift: 3 },
  explainer: { label: 'Explainers', shift: 2 },
  beat_close: { label: 'Beat the Close', shift: 1 },
  board: { label: 'The Top 5', shift: 1 },
  preview: { label: 'Game preview', shift: 1 },
};
export const FORMAT_KEYS = Object.keys(FORMATS);
export const formatOf = (kind) => (FORMATS[kind] ? kind : 'called_it');

/** The (up to four) slides X carries, by name: the cover first, then the ones that prove the most. */
export function pickXSlides(names) {
  const wanted = ['cover', 'numbers', 'units', 'records', 'board', 'top', 'misses', 'beat', 'short', 'calls', 'why', 'list1', 'spotlight1', 'teams', 'spotlight2', 'list2', 'p1', 'p2', 'p3', 'cta'];
  return wanted.filter((n) => names.includes(n)).slice(0, 4);
}

/** An explainer's X thread is stored as one text, posts separated by a line of three dashes. */
export const THREAD_BREAK = '\n---\n';
export const splitThread = (text) => String(text ?? '').split(/\n\s*---\s*\n/).map((t) => t.trim()).filter(Boolean);
