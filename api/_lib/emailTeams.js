/**
 * The followed-team part of an email: which of a reader's teams get the full
 * card, and which are linked by name.
 *
 * NFL follows get the card the app shows (buildNflTeamHub: record, record
 * against the spread, the game and line, Maximus's call, injuries, a unit
 * mismatch, a headline). It is built once per run for every NFL team any
 * recipient follows, then handed out per reader.
 *
 * Follows in other sports are listed as links to their team pages until
 * those sports have a card of their own.
 */
import { parseStoredSlug } from '../../src/utils/followSlugs.js';
import { TEAMS } from '../../src/data/teams.js';
import { MLB_TEAMS } from '../../src/sports/mlb/teams.js';
import { NBA_TEAMS } from '../../src/sports/nba/teams.js';
import { buildNflTeamHub, HUB_MAX_TEAMS } from './teamHub.js';

/** Cards shown in one email. Free accounts follow up to 3 teams; nobody needs more than this in an inbox. */
export const EMAIL_TEAM_CARDS = 3;
const OTHER_LINKS = 4;
/** Longest a run waits for the cards. Without them the email goes out with the follow prompt or the short rows. */
const HUB_WAIT_MS = 20_000;

const NAMES = {
  nba: new Map(NBA_TEAMS.map((t) => [t.slug, t.name])),
  mlb: new Map(MLB_TEAMS.map((t) => [t.slug, t.name])),
  ncaam: new Map(TEAMS.map((t) => [t.slug, t.name])),
};
const SEASON_ORDER = { nba: 0, ncaam: 1, mlb: 2 };

/** A reader's stored follows, split into NFL slugs and named links for the rest. */
export function splitFollows(storedSlugs = []) {
  const nfl = [];
  const other = [];
  for (const stored of storedSlugs) {
    const parsed = parseStoredSlug(stored);
    if (!parsed) continue;
    if (parsed.sport === 'nfl') { if (!nfl.includes(parsed.slug)) nfl.push(parsed.slug); continue; }
    const name = NAMES[parsed.sport]?.get(parsed.slug);
    if (name) other.push({ sport: parsed.sport, slug: parsed.slug, name, path: `/${parsed.sport}/teams/${parsed.slug}` });
  }
  other.sort((a, b) => SEASON_ORDER[a.sport] - SEASON_ORDER[b.sport]);
  return { nfl, other };
}

/**
 * Build the card for every NFL team in `slugs`, once.
 * @returns {Promise<Map<string, object>>} slug → hub team; empty when the sources are down or slow
 */
export async function buildFollowedNflTeams(slugs, { connector, limits, waitMs = HUB_WAIT_MS } = {}) {
  const wanted = [...new Set(slugs)];
  const out = new Map();
  if (wanted.length === 0 || !connector) return out;
  const batches = [];
  for (let i = 0; i < wanted.length; i += HUB_MAX_TEAMS) batches.push(wanted.slice(i, i + HUB_MAX_TEAMS));
  try {
    const built = await Promise.race([
      Promise.all(batches.map((b) => buildNflTeamHub(b, { connector, limits }).catch(() => ({ teams: [] })))),
      new Promise((resolve) => setTimeout(() => resolve(null), waitMs)),
    ]);
    for (const hub of built || []) for (const t of hub.teams || []) out.set(t.slug, t);
  } catch (err) {
    console.warn(`[emailTeams] followed-team cards failed: ${err?.message || err}`);
  }
  return out;
}

/** What one reader's email shows. */
export function teamsForReader(storedSlugs, hubBySlug = new Map()) {
  const { nfl, other } = splitFollows(storedSlugs);
  const cards = nfl.map((s) => hubBySlug.get(s)).filter(Boolean);
  return {
    myTeams: cards.slice(0, EMAIL_TEAM_CARDS),
    myTeamsTotal: cards.length,
    otherTeams: other.slice(0, OTHER_LINKS),
    // The template's own check for "follows an NFL team" when no card could be built.
    nflSlugs: nfl,
  };
}
