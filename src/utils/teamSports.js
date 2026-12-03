/**
 * The teams a user can follow, by sport.
 *
 * Each team's `slug` here is the key stored in user_teams (see followSlugs.js):
 * the plain slug for NFL, MLB and college, and "nba:bos" for the NBA, whose
 * codes collide with MLB's. `local` is the plain slug the sport's own pages
 * and the per-sport local store use.
 */
import { TEAMS } from '../data/teams';
import { MLB_TEAMS } from '../sports/mlb/teams';
import { NBA_TEAMS } from '../sports/nba/teams';
import { NFL_TEAMS, getNflLogoUrl } from '../sports/nfl/teams';
import { getMlbEspnLogoUrl } from './espnMlbLogos';
import { getNbaEspnLogoUrl } from './espnNbaLogos';
import { storedSlug, parseStoredSlug, splitStoredBySport } from './followSlugs';

const nfl = NFL_TEAMS.map((t) => ({ slug: t.slug, local: t.slug, name: t.name, group: t.division, abbrev: t.abbrev, sport: 'nfl', logo: getNflLogoUrl(t.slug) }));
const nba = NBA_TEAMS.map((t) => ({ slug: storedSlug('nba', t.slug), local: t.slug, name: t.name, group: t.division, abbrev: t.abbrev, sport: 'nba', logo: getNbaEspnLogoUrl(t.slug) }));
const mlb = MLB_TEAMS.map((t) => ({ slug: t.slug, local: t.slug, name: t.name, group: t.division, abbrev: t.abbrev, sport: 'mlb', logo: getMlbEspnLogoUrl(t.slug) }));
// College logos come from the TeamLogo component, which needs the full team record.
const ncaam = TEAMS.map((t) => ({ slug: t.slug, local: t.slug, name: t.name, group: t.conference, sport: 'ncaam', logo: null, record: t }));

/** Sports a user can follow teams in, football first. */
export const FOLLOW_SPORTS = [
  { id: 'nfl',   label: 'NFL',                teams: nfl,   search: 'Search NFL teams' },
  { id: 'nba',   label: 'NBA',                teams: nba,   search: 'Search NBA teams' },
  { id: 'ncaam', label: 'College basketball', teams: ncaam, search: 'Search by school or conference' },
  { id: 'mlb',   label: 'MLB',                teams: mlb,   search: 'Search MLB teams' },
];

const BY_SLUG = new Map();
for (const sport of FOLLOW_SPORTS) for (const team of sport.teams) if (!BY_SLUG.has(team.slug)) BY_SLUG.set(team.slug, team);

/** { slug, local, name, group, sport, logo } for a stored key, or null for one we do not know. */
export function teamBySlug(slug) {
  const direct = BY_SLUG.get(slug);
  if (direct) return direct;
  // A bare NBA code saved before the prefix existed.
  const hit = parseStoredSlug(slug);
  return hit ? BY_SLUG.get(storedSlug(hit.sport, hit.slug)) || null : null;
}

/** 'nfl' | 'nba' | 'ncaam' | 'mlb' | null */
export function sportOfSlug(slug) {
  return teamBySlug(slug)?.sport || null;
}

/** Split a mixed list of stored keys into each sport's plain slugs. Unknown keys are dropped. */
export function splitBySport(slugs = []) {
  return splitStoredBySport(slugs);
}

export { storedSlug };
