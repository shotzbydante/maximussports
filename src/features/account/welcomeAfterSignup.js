/**
 * Hands the "you're in" moment across the page reload that ends an inline sign-up.
 *
 * The email box under a pick (EmailCapture) confirms the code and then reloads
 * through /auth/callback, so nothing on the page survives. Settings shows a
 * Pro offer on its finish screen (WelcomeProCard), but inline sign-ups never
 * pass through Settings: in December 2026 they were the only way people were
 * signing up, and none saw the offer. markWelcome() leaves a note before the
 * reload; takeWelcome() reads it once on the other side.
 */
const KEY = 'mx_welcome_pro';
/** A note older than this is from an earlier visit, not this sign-up. */
export const WELCOME_MAX_AGE_MS = 10 * 60 * 1000;

export function markWelcome({ sport, placement } = {}, { storage = safeStorage(), now = Date.now() } = {}) {
  try { storage?.setItem(KEY, JSON.stringify({ sport: sport || null, placement: placement || null, at: now })); } catch { /* private mode */ }
}

/** The note, once: it is removed as it is read. Null when there is none or it is stale. */
export function takeWelcome({ storage = safeStorage(), now = Date.now() } = {}) {
  let raw = null;
  try { raw = storage?.getItem(KEY); storage?.removeItem(KEY); } catch { return null; }
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v || typeof v.at !== 'number' || now - v.at > WELCOME_MAX_AGE_MS || now < v.at) return null;
    return { sport: v.sport || null, placement: v.placement || null };
  } catch { return null; }
}

function safeStorage() {
  try { return typeof window !== 'undefined' ? window.sessionStorage : null; } catch { return null; }
}
