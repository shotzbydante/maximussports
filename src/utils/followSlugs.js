/**
 * How a followed team is written in user_teams.team_slug.
 *
 * The table keeps one text key per follow and no sport. NFL nicknames, MLB
 * codes and school names never overlap, so they are stored as they are. NBA
 * codes do overlap MLB's ("bos" is the Celtics and the Red Sox), so an NBA
 * follow is stored with a prefix: "nba:bos".
 *
 * Inside the app each sport keeps its own list of plain slugs ("bos" in the
 * NBA list). The stored form is only for the database and the pin API.
 *
 * No browser or logo imports here: the API routes use this file too.
 */
import { TEAMS } from '../data/teams.js';
import { MLB_TEAMS } from '../sports/mlb/teams.js';
import { NBA_TEAMS } from '../sports/nba/teams.js';
import { NFL_TEAMS } from '../sports/nfl/teams.js';

export const NBA_PREFIX = 'nba:';

const NFL = new Set(NFL_TEAMS.map((t) => t.slug));
const MLB = new Set(MLB_TEAMS.map((t) => t.slug));
const NBA = new Set(NBA_TEAMS.map((t) => t.slug));
const NCAAM = new Set(TEAMS.map((t) => t.slug));

/** The key to store for a team in a sport. Safe to call on a key that is already stored. */
export function storedSlug(sport, slug) {
  const s = String(slug || '').trim();
  if (!s || s.startsWith(NBA_PREFIX)) return s;
  return sport === 'nba' ? `${NBA_PREFIX}${s}` : s;
}

/**
 * { sport, slug } for a stored key, or null for one we do not know.
 * A bare NBA code that no MLB team uses ("lal") reads as NBA: a few follows
 * were saved that way before the prefix existed.
 */
export function parseStoredSlug(stored) {
  const s = String(stored || '').trim();
  if (!s) return null;
  if (s.startsWith(NBA_PREFIX)) {
    const slug = s.slice(NBA_PREFIX.length);
    return NBA.has(slug) ? { sport: 'nba', slug } : null;
  }
  if (NFL.has(s)) return { sport: 'nfl', slug: s };
  if (MLB.has(s)) return { sport: 'mlb', slug: s };
  if (NBA.has(s)) return { sport: 'nba', slug: s };
  if (NCAAM.has(s)) return { sport: 'ncaam', slug: s };
  return null;
}

/** Is this a key the pin API should accept? */
export function isKnownStoredSlug(stored) {
  return parseStoredSlug(stored) !== null;
}

/** Stored keys split into each sport's plain slugs. Unknown keys are dropped. */
export function splitStoredBySport(storedSlugs = []) {
  const out = { nfl: [], nba: [], ncaam: [], mlb: [] };
  for (const stored of storedSlugs) {
    const hit = parseStoredSlug(stored);
    if (hit && !out[hit.sport].includes(hit.slug)) out[hit.sport].push(hit.slug);
  }
  return out;
}

/** A bare NBA code saved before the prefix, for a team MLB has no code for. */
export function legacyNbaKey(stored) {
  const s = String(stored || '');
  if (!s.startsWith(NBA_PREFIX)) return null;
  const slug = s.slice(NBA_PREFIX.length);
  return NBA.has(slug) && !MLB.has(slug) ? slug : null;
}
