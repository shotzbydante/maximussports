/**
 * Game normalization for the NCAAM pages, picks engine and Ask Maximus.
 * The same game shape the NFL and NBA sections use, so the shared cards,
 * the settlement code and the chat tools work without a special case.
 *
 * ESPN's college scoreboard returns only Top 25 games unless it is asked
 * for a group. `groups=50` is every Division I game.
 */

import { getTeamSlug } from '../../../src/utils/teamSlug.js';
import { todayET, etDateCompact } from '../../_lib/dateWindows.js';
import { schoolName } from '../../../src/features/ncaam/schoolName.js';

export const ESPN_SCOREBOARD = 'https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard';
export const FETCH_TIMEOUT_MS = 8000;
const D1_GROUP = '50';
/** Two 20-minute halves; overtime periods are five minutes. */
export const HALF_MINUTES = 20;

/** "8-0": the overall record ESPN lists for a team on the scoreboard. */
function recordOf(comp) {
  const records = Array.isArray(comp?.records) ? comp.records : [];
  const overall = records.find((r) => r?.name === 'overall' || r?.type === 'total') || records[0];
  return overall?.summary || null;
}

/** AP rank 1 to 25, or null. ESPN sends 99 for an unranked team. */
function rankOf(comp) {
  const r = Number(comp?.curatedRank?.current);
  return Number.isFinite(r) && r >= 1 && r <= 25 ? r : null;
}

export function resolveTeam(comp) {
  const t = comp?.team || {};
  const espnId = String(t.id || comp?.id || '');
  const fullName = t.displayName || t.shortDisplayName || t.name || 'TBD';
  const ours = getTeamSlug(fullName);
  return {
    // Teams the app has a page for keep their slug; every other team is keyed by its ESPN id.
    slug: ours || (espnId ? `ncaa-${espnId}` : null),
    hasPage: !!ours,
    espnId: espnId || null,
    // The school as it is said in a sentence: "Arizona State", not ESPN's short "Arizona St".
    name: t.location || schoolName(fullName) || t.shortDisplayName || fullName,
    fullName,
    abbrev: t.abbreviation || '',
    logo: t.logo || (espnId ? `https://a.espncdn.com/i/teamlogos/ncaa/500/${espnId}.png` : null),
    score: comp?.score != null && comp.score !== '' ? Number(comp.score) : null,
    record: recordOf(comp),
    rank: rankOf(comp),
  };
}

/** A national network is named; a local station is not. */
function broadcastOf(comp) {
  const list = Array.isArray(comp?.broadcasts) ? comp.broadcasts : [];
  const national = list.find((b) => String(b?.market || '').toLowerCase() === 'national');
  const geo = (Array.isArray(comp?.geoBroadcasts) ? comp.geoBroadcasts : [])
    .find((b) => String(b?.market?.type || '').toLowerCase() === 'national');
  return { network: national?.names?.[0] || geo?.media?.shortName || null };
}

export function normalizeEvent(ev) {
  const comp = ev?.competitions?.[0];
  if (!comp) return null;
  const status = comp.status || ev.status || {};
  const type = status.type || {};
  // A postponed or cancelled game is not on the slate.
  if (/POSTPONED|CANCELED|CANCELLED|FORFEIT/i.test(type.name || '')) return null;
  const isLive = type.state === 'in';
  const isFinal = type.state === 'post';

  const competitors = comp.competitors || [];
  const home = resolveTeam(competitors.find((c) => c.homeAway === 'home'));
  const away = resolveTeam(competitors.find((c) => c.homeAway === 'away'));
  if (!home.slug || !away.slug) return null;

  const period = Number(status.period);
  const periodLabel = type.shortDetail || type.description || null;
  const isOvertime = (Number.isFinite(period) && period > 2) || /\bOT\b/i.test(periodLabel || '');
  const overtimeCount = Number.isFinite(period) && period > 2 ? period - 2 : (isOvertime ? 1 : 0);

  // ESPN's own line, used only until the multi-book feed fills in.
  const o = comp.odds?.[0] || null;
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const moneyline = o && (o.homeTeamOdds?.moneyLine != null || o.awayTeamOdds?.moneyLine != null)
    ? { home: o.homeTeamOdds?.moneyLine ?? null, away: o.awayTeamOdds?.moneyLine ?? null } : null;

  return {
    gameId: String(ev.id),
    sport: 'ncaam',
    status: isLive ? 'live' : isFinal ? 'final' : 'upcoming',
    startTime: ev.date || comp.date || null,
    teams: { away, home },
    // A ranked team, or one the app has a team page for.
    featured: home.rank != null || away.rank != null || home.hasPage || away.hasPage,
    conferenceGame: !!comp.conferenceCompetition,
    note: comp.notes?.[0]?.headline || null,
    venue: {
      name: comp.venue?.fullName || null,
      city: comp.venue?.address?.city || null,
      state: comp.venue?.address?.state || null,
      neutralSite: !!comp.neutralSite,
    },
    gameState: {
      periodLabel,
      period: Number.isFinite(period) ? period : null,
      clock: status.displayClock || null,
      isOvertime,
      overtimeCount,
      isLive,
      isFinal,
      statusText: type.description || (isLive ? 'In Progress' : isFinal ? 'Final' : 'Scheduled'),
    },
    market: { pregameSpread: o ? num(o.spread) : null, pregameTotal: o ? num(o.overUnder) : null, moneyline, booksCount: null, books: [] },
    links: { gamecastUrl: `https://www.espn.com/mens-college-basketball/game/_/gameId/${ev.id}` },
    broadcast: broadcastOf(comp),
  };
}

/**
 * One day of Division I games. `dateStr` is YYYYMMDD; the default is today
 * in Eastern time, which is how the sport's day is counted.
 */
export async function fetchScoreboard({ dateStr = null, fetchImpl = fetch } = {}) {
  const day = dateStr || etDateCompact(todayET());
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const r = await fetchImpl(`${ESPN_SCOREBOARD}?groups=${D1_GROUP}&limit=400&dates=${day}`, { signal: controller.signal });
    if (!r.ok) return [];
    const data = await r.json();
    return (Array.isArray(data.events) ? data.events : []).map(normalizeEvent).filter(Boolean);
  } catch { return []; }
  finally { clearTimeout(timer); }
}

/** Finals for one Eastern calendar day ('YYYY-MM-DD'), for grading. */
export async function fetchFinalsForDate(slateDate) {
  const games = await fetchScoreboard({ dateStr: etDateCompact(slateDate) });
  return games.filter((g) => g.status === 'final');
}
