/**
 * Teams a signed-out visitor tapped Follow on, kept in the browser until they
 * have an account. Sign-up preselects them; a returning member gets them
 * followed after signing in.
 */
const KEY = 'mx_pending_follow';
const MAX = 3;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SPORTS = new Set(['nfl', 'nba', 'ncaam', 'mlb']);

function read() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    if (!Array.isArray(list)) return [];
    const now = Date.now();
    return list.filter((p) => p && SPORTS.has(p.sport) && typeof p.slug === 'string' && p.slug && now - (p.ts || 0) < MAX_AGE_MS);
  } catch { return []; }
}

/** [{ sport, slug, surface, ts }], oldest first. */
export function getPendingFollows() {
  return read();
}

export function rememberPendingFollow({ sport, slug, surface }) {
  if (!SPORTS.has(sport) || !slug) return;
  try {
    const rest = read().filter((p) => !(p.sport === sport && p.slug === slug));
    const next = [...rest, { sport, slug, surface: surface || null, ts: Date.now() }].slice(-MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* private mode or quota: the tap still leads to sign-up */ }
}

export function clearPendingFollows() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
