/**
 * Injury reports for every sport's game pages and pick cards.
 *
 * NFL already has its own module (nflInjuries.js); this one adds the NBA and
 * college basketball from the same ESPN league feeds and puts all three behind
 * one shape, keyed by the team slug the app uses:
 *
 *   { teams: { [slug]: [player, ...] }, generatedAt, ok }
 *
 * College programs are not required to publish a report, so the league feed
 * is thin. When a team is missing from it, the game's own ESPN summary is
 * tried, and when that has nothing either the page says no report exists
 * instead of implying everyone is healthy.
 *
 * Nothing here feeds the pick engines. It is shown beside the picks so a
 * reader can see what the model cannot.
 */

import { createCache, coalesce } from '../_cache.js';
import { getJson, setJson } from '../_globalCache.js';
import { getNflInjuries } from './nflInjuries.js';
import { NBA_ESPN_IDS } from '../../src/sports/nba/teams.js';
import { getTeamSlug } from '../../src/utils/teamSlug.js';

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/basketball';
const LEAGUE = { nba: 'nba', ncaam: 'mens-college-basketball' };
const FETCH_TIMEOUT_MS = 10_000;
const MEMO_TTL_MS = 15 * 60 * 1000;
const KV_TTL_SEC = 20 * 60;

const cache = createCache(MEMO_TTL_MS);
const summaryCache = createCache(MEMO_TTL_MS);

export const SPORTS = ['nfl', 'nba', 'ncaam'];

/** Most severe first. */
export const STATUS_ORDER = ['out', 'doubtful', 'questionable', 'dayToDay', 'ir', 'other'];
const STATUS_LABEL = {
  out: 'Out', doubtful: 'Doubtful', questionable: 'Questionable', dayToDay: 'Day-to-day', ir: 'Injured reserve', other: 'Other',
};
/** The statuses that say a player may miss this game. Injured reserve is weeks old and already in the line. */
export const GAME_STATUSES = ['out', 'doubtful', 'questionable', 'dayToDay'];

const NBA_SLUG_BY_ESPN_ID = Object.fromEntries(Object.entries(NBA_ESPN_IDS).map(([slug, id]) => [String(id), slug]));

/** ESPN status → one of STATUS_ORDER, or null for a player who is available. */
export function normalizeStatus(item) {
  const name = String(item?.type?.name || '').toUpperCase();
  const text = String(item?.status || item?.type?.description || '').toLowerCase().trim();
  if (name.endsWith('_ACTIVE') || text === 'active' || text === 'available' || text === 'probable') return null;
  if (name.endsWith('_OUT') || text === 'out' || text.startsWith('out ')) return 'out';
  if (name.endsWith('_DOUBTFUL') || text === 'doubtful') return 'doubtful';
  if (name.endsWith('_QUESTIONABLE') || text === 'questionable') return 'questionable';
  if (name.includes('DAYTODAY') || name.includes('DAY_TO_DAY') || /day.?to.?day/.test(text)) return 'dayToDay';
  if (name.includes('_IR') || text.includes('injured reserve')) return 'ir';
  return 'other';
}

function clip(text, max) {
  const t = String(text || '').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

function bodyPart(details) {
  const t = String(details?.type || '').trim();
  return t && t.toLowerCase() !== 'not specified' ? t : null;
}

function playerOf(item, teamSlug) {
  const status = normalizeStatus(item);
  const name = item?.athlete?.displayName;
  if (!status || !name) return null;
  return {
    id: String(item.id || `${teamSlug}-${name}`),
    name,
    position: item.athlete?.position?.abbreviation || null,
    status,
    statusLabel: status === 'other' ? (clip(item.status, 24) || STATUS_LABEL.other) : STATUS_LABEL[status],
    injury: bodyPart(item.details),
    returnDate: item.details?.returnDate || null,
    comment: clip(item.shortComment, 200) || null,
    updatedAt: item.date || null,
  };
}

export function sortPlayers(list) {
  return [...list].sort((a, b) =>
    STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)
    || String(a.name).localeCompare(String(b.name)));
}

/** The app's slug for an ESPN team entry. */
export function slugFor(sport, espnId, displayName) {
  if (sport === 'nba') return NBA_SLUG_BY_ESPN_ID[String(espnId)] || null;
  if (sport === 'ncaam') return getTeamSlug(displayName || '') || (espnId ? `ncaa-${espnId}` : null);
  return null;
}

/**
 * ESPN's league injuries response, or the `injuries` block of a game summary
 * (same items, the team under `team`).
 * @returns {{ teams: Record<string, Array<object>> }}
 */
export function parseInjuries(json, sport) {
  const teams = {};
  for (const entry of json?.injuries || []) {
    const id = entry?.team?.id ?? entry?.id;
    const displayName = entry?.team?.displayName ?? entry?.displayName;
    const slug = slugFor(sport, id, displayName);
    if (!slug) continue;
    const list = [];
    for (const item of entry?.injuries || []) {
      const p = playerOf(item, slug);
      if (p) list.push(p);
    }
    teams[slug] = sortPlayers(list);
  }
  return { teams };
}

/**
 * Counts for one team and the names worth a mention on a pick card: players
 * who may miss this game, most severe first.
 */
export function summarize(list = []) {
  const out = { out: 0, doubtful: 0, questionable: 0, dayToDay: 0, ir: 0, other: 0, total: list.length, players: [] };
  for (const p of list) {
    if (out[p.status] != null) out[p.status] += 1;
    if (GAME_STATUSES.includes(p.status) && out.players.length < 4) {
      out.players.push({ name: p.name, position: p.position, status: p.status, statusLabel: p.statusLabel });
    }
  }
  out.gameWeek = out.out + out.doubtful + out.questionable + out.dayToDay;
  return out;
}

async function fetchJson(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  return r.json();
}

/**
 * The league report for a sport.
 * @returns {Promise<{ teams: Record<string, Array<object>>, generatedAt: string|null, ok: boolean, stale?: boolean }>}
 */
export async function getInjuries(sport) {
  if (sport === 'nfl') return getNflInjuries();
  if (!LEAGUE[sport]) return { teams: {}, generatedAt: null, ok: false };
  const key = `injuries:${sport}:v1`;
  const cached = cache.get(key);
  if (cached) return cached;
  try {
    const result = await coalesce(key, async () => {
      const fromKv = await getJson(key).catch(() => null);
      if (fromKv?.teams && fromKv.generatedAt && Date.now() - Date.parse(fromKv.generatedAt) < KV_TTL_SEC * 1000) return fromKv;
      const parsed = parseInjuries(await fetchJson(`${ESPN}/${LEAGUE[sport]}/injuries`), sport);
      // The NBA always lists somebody. An empty college feed is normal and still a valid answer.
      if (sport === 'nba' && Object.keys(parsed.teams).length === 0) throw new Error('ESPN NBA injuries: empty');
      const fresh = { ...parsed, generatedAt: new Date().toISOString(), ok: true };
      setJson(key, fresh, { exSeconds: KV_TTL_SEC * 4 }).catch(() => {});
      return fresh;
    });
    cache.set(key, result);
    return result;
  } catch (err) {
    const stale = cache.getMaybeStale(key);
    if (stale?.value) return { ...stale.value, stale: true };
    const lastKnown = await getJson(key).catch(() => null);
    if (lastKnown?.teams) return { ...lastKnown, stale: true };
    return { teams: {}, generatedAt: null, ok: false, error: err?.message };
  }
}

/** The injuries block of one game's ESPN summary, for teams the league feed does not carry. */
async function getGameSummaryInjuries(sport, gameId) {
  if (!LEAGUE[sport] || !/^\d+$/.test(String(gameId || ''))) return null;
  const key = `injuries:${sport}:game:${gameId}`;
  const cached = summaryCache.get(key);
  if (cached) return cached;
  try {
    const parsed = parseInjuries(await fetchJson(`${ESPN}/${LEAGUE[sport]}/summary?event=${gameId}`), sport);
    summaryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Both teams' reports for one game.
 * `listed` is false for a side when no source carries that team at all, which
 * is different from a team with a report and nobody on it.
 */
export async function getGameInjuries({ sport, away, home, gameId }) {
  const league = await getInjuries(sport);
  let teams = league.teams || {};
  const missing = [away, home].filter((slug) => slug && !teams[slug]);
  // NFL and NBA feeds list every team that has an injury; a team not in them has none.
  const leagueIsComplete = sport !== 'ncaam' && league.ok !== false;
  if (missing.length > 0 && !leagueIsComplete) {
    const fromGame = await getGameSummaryInjuries(sport, gameId);
    if (fromGame?.teams) teams = { ...teams, ...Object.fromEntries(missing.filter((m) => fromGame.teams[m]).map((m) => [m, fromGame.teams[m]])) };
  }
  const side = (slug) => {
    const list = slug ? teams[slug] : null;
    const listed = !!list || (leagueIsComplete && !!slug);
    return { listed, players: list || [], summary: summarize(list || []) };
  };
  return {
    away: side(away),
    home: side(home),
    ok: league.ok !== false,
    stale: !!league.stale,
    generatedAt: league.generatedAt || null,
  };
}

/** Per-team counts and names for a whole sport, for the picks pages. */
export async function getInjurySummaries(sport) {
  const league = await getInjuries(sport);
  const teams = {};
  for (const [slug, list] of Object.entries(league.teams || {})) {
    const s = summarize(list);
    if (s.gameWeek > 0) teams[slug] = s;
  }
  return { teams, ok: league.ok !== false, stale: !!league.stale, generatedAt: league.generatedAt || null };
}
