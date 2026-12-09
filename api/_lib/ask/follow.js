/**
 * The Follow offer: a button under an answer that is about one team the
 * visitor does not follow yet.
 *
 * Decided here, never by the model, so it cannot be talked into or out of
 * it and the copy never varies. The rules:
 *   - the answer is clearly about one team: a team card was shown, the chat
 *     was opened from that team's page, or the question names one NFL team;
 *   - they do not already follow it;
 *   - no Follow offer has been made earlier in this conversation.
 * The page handles the tap: a guest goes to sign-up with the team kept, a
 * free account at its limit sees the Pro offer.
 */
import { NFL_TEAMS } from '../../../src/sports/nfl/teams.js';
import { TEAMS as CBB_TEAMS } from '../../../src/data/teams.js';
import { splitStoredBySport } from '../../../src/utils/followSlugs.js';
import { NBA_TEAMS, nbaNickname } from '../../../src/sports/nba/teams.js';
import { MLB_TEAMS } from '../../../src/sports/mlb/teams.js';
import { schoolName } from '../../../src/features/ncaam/schoolName.js';

const NFL_BY_SLUG = new Map(NFL_TEAMS.map((t) => [t.slug, t]));
const CBB_BY_SLUG = new Map(CBB_TEAMS.map((t) => [t.slug, t]));
const NBA_SLUGS = new Set(NBA_TEAMS.map((t) => t.slug));
const MLB_BY_SLUG = new Map(MLB_TEAMS.map((t) => [t.slug, t]));
const SPORT_LABEL = { nfl: 'NFL', nba: 'NBA', ncaam: 'college basketball', mlb: 'MLB' };

/** NFL teams named in a question, by nickname or full name. "49ers" and "niners" both count. */
export function nflTeamsNamed(text) {
  const hay = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ')} `;
  const hits = [];
  for (const t of NFL_TEAMS) {
    const names = [t.nickname, t.slug, t.name].filter(Boolean).map((s) => String(s).toLowerCase());
    if (t.slug === '49ers') names.push('niners');
    if (names.some((n) => hay.includes(` ${n} `))) hits.push(t.slug);
  }
  return [...new Set(hits)];
}

/** Followed teams by sport, as names the model can use: { nfl: ['Chiefs'], nba: [...], ... } */
export function followsBySport(storedSlugs = []) {
  const by = splitStoredBySport(storedSlugs);
  const name = {
    nfl: (s) => NFL_BY_SLUG.get(s)?.nickname || NFL_BY_SLUG.get(s)?.name,
    ncaam: (s) => (CBB_BY_SLUG.get(s) ? schoolName(CBB_BY_SLUG.get(s).name) : null),
    nba: (s) => (NBA_SLUGS.has(s) ? nbaNickname(s) : null),
    mlb: (s) => MLB_BY_SLUG.get(s)?.name || null,
  };
  const out = {};
  for (const sport of Object.keys(by)) {
    const names = by[sport].map(name[sport]).filter(Boolean);
    if (names.length) out[sport] = names;
  }
  return out;
}

/** "Chiefs and Bills (NFL); Celtics (NBA)" or '' when they follow nobody. */
export function followsLine(bySport = {}) {
  return Object.entries(bySport)
    .map(([sport, names]) => `${names.join(', ')} (${SPORT_LABEL[sport] || sport})`)
    .join('; ');
}

const offeredBefore = (history = []) => history.some((m) => (m?.cards || []).some((c) => c?.type === 'follow'));

/**
 * The team this answer is about, or null when there is no single one.
 * @returns {{ sport: 'nfl'|'ncaam'|'nba', slug: string, name: string } | null}
 */
export function subjectTeam({ cards = [], page = null, text = '' }) {
  const teamCards = cards.filter((c) => c?.type === 'team' && c.team?.slug);
  if (teamCards.length === 1 && NFL_BY_SLUG.has(teamCards[0].team.slug)) {
    const t = NFL_BY_SLUG.get(teamCards[0].team.slug);
    return { sport: 'nfl', slug: t.slug, name: t.nickname || t.name };
  }
  if (teamCards.length > 1) return null;
  if (page?.kind === 'team' && page.teams?.length === 1) {
    const slug = page.teams[0];
    if (page.league === 'ncaam' && CBB_BY_SLUG.has(slug)) return { sport: 'ncaam', slug, name: schoolName(CBB_BY_SLUG.get(slug).name) };
    if (!page.league && NFL_BY_SLUG.has(slug)) return { sport: 'nfl', slug, name: NFL_BY_SLUG.get(slug).nickname };
  }
  if (page?.kind === 'team' && page.league === 'nba' && page.teams?.length === 1 && NBA_SLUGS.has(page.teams[0])) {
    return { sport: 'nba', slug: page.teams[0], name: nbaNickname(page.teams[0]) };
  }
  // College and NBA questions name teams too loosely to match here, and NBA slugs overlap NFL ones.
  if (page?.league === 'ncaam' || page?.league === 'nba') return null;
  const named = nflTeamsNamed(text);
  if (named.length === 1) return { sport: 'nfl', slug: named[0], name: NFL_BY_SLUG.get(named[0]).nickname };
  return null;
}

/**
 * The Follow card for this turn, or null.
 * @param {object} o
 * @param {Array}  o.cards    cards the answer shows
 * @param {object} o.page     the cleaned page the chat was opened from
 * @param {string} o.text     the question
 * @param {Array}  o.history  earlier messages, with their cards when stored
 * @param {string[]} o.followed stored user_teams keys
 * @param {boolean} [o.distress] true when the answer is the problem-gambling line: never sell then
 */
export function followOffer({ cards = [], page = null, text = '', history = [], followed = [], distress = false }) {
  if (distress || offeredBefore(history)) return null;
  const team = subjectTeam({ cards, page, text });
  if (!team) return null;
  const mine = splitStoredBySport(followed);
  if ((mine[team.sport] || []).includes(team.slug)) return null;
  return {
    type: 'follow',
    id: `follow-${team.sport}-${team.slug}`,
    sport: team.sport,
    slug: team.slug,
    name: team.name,
    first: followed.length === 0,
  };
}
