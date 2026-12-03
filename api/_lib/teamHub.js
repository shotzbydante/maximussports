/**
 * What a followed NFL team's card shows: record, record against the spread,
 * this week's game and line, Maximus's call on it, injuries, the lopsided
 * position-group matchups and the latest headlines.
 *
 * Built over the Ask Maximus connector, so every number here is the one the
 * NFL pages and chat already show, and a guest sees only the calls the
 * signed-out picks page shows (policy.openPickIds).
 *
 * Nothing is invented: a part with no data is left null and the card omits it.
 */
import { NFL_TEAMS, getNflTeamBySlug } from '../../src/sports/nfl/teams.js';
import { NFLVERSE_TO_ABBREV } from '../../src/features/nfl/data/nflverse.js';
import { fmtAts } from '../../src/features/nfl/picks/v2/atsForm.js';
import { UNIT_LABELS } from '../../src/features/nfl/picks/v2/units.js';
import { pickCard } from './ask/cards.js';
import { openPickIds, splitBoard } from './ask/policy.js';

export const HUB_MAX_TEAMS = 12;

const BY_ABBREV = new Map(NFL_TEAMS.map((t) => [t.abbrev, t]));
const teamForCode = (code) => BY_ABBREV.get(NFLVERSE_TO_ABBREV[code] || code) || null;
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const settle = (p) => Promise.resolve(p).catch(() => null);

const STATUS_ORDER = { out: 0, doubtful: 1, questionable: 2 };

function atsFor(slug, data) {
  if (!data?.table) return null;
  const row = Object.values(data.table).find((r) => teamForCode(r.team)?.slug === slug);
  if (!row || !row.games) return null;
  return {
    record: fmtAts(row.ats),
    coverPct: num(row.atsPct) != null ? Math.round(row.atsPct * 100) : null,
    avgCover: num(row.avgCover),
    last5: typeof row.last5 === 'string' ? row.last5.split('').filter((c) => 'WLP'.includes(c)) : [],
    // Covering clearly more or less often than winning.
    note: row.gap >= 0.15 ? 'Covers more often than it wins' : row.gap <= -0.15 ? 'Wins more often than it covers' : null,
    throughWeek: data.throughWeek ?? null,
  };
}

function gameFor(slug, games) {
  const g = (games || []).find((x) => x.teams?.home?.slug === slug || x.teams?.away?.slug === slug);
  if (!g) return null;
  const isHome = g.teams.home.slug === slug;
  const us = isHome ? g.teams.home : g.teams.away;
  const opp = isHome ? g.teams.away : g.teams.home;
  const spreadHome = num(g.market?.pregameSpread);
  return {
    raw: g,
    game: {
      gameId: String(g.gameId),
      status: g.status || 'upcoming',
      clock: g.gameState?.periodLabel || null,
      isHome,
      opponent: { slug: opp.slug, abbrev: opp.abbrev, name: opp.nickname || opp.name },
      startTime: g.startTime || null,
      network: g.broadcast?.network || null,
      score: num(us.score) != null && num(opp.score) != null ? { us: num(us.score), them: num(opp.score) } : null,
      spread: spreadHome == null ? null : (isHome ? spreadHome : -spreadHome),
      total: num(g.market?.pregameTotal),
    },
  };
}

/** The lopsided unit matchups that involve this team, as plain words. */
function edgesFor(team, raw) {
  const list = raw?.engine?.units?.mismatches || [];
  const mine = (code) => teamForCode(code)?.slug === team.slug;
  const label = (key) => String(UNIT_LABELS[key] || key).toLowerCase();
  const nick = (code) => teamForCode(code)?.nickname || code;
  return list
    .filter((u) => mine(u.offenseTeam) || mine(u.defenseTeam))
    .slice(0, 2)
    .map((u) => {
      const onOffense = mine(u.offenseTeam);
      // gap > 0: the offense has the better unit.
      const favours = (u.gap > 0) === onOffense;
      return {
        favours: favours ? 'us' : 'them',
        text: onOffense
          ? `${team.nickname} ${label(u.offense)} against ${nick(u.defenseTeam)} ${label(u.defense)}`
          : `${nick(u.offenseTeam)} ${label(u.offense)} against ${team.nickname} ${label(u.defense)}`,
        grades: [num(u.offenseGrade), num(u.defenseGrade)],
      };
    });
}

/** Maximus's strongest call on a game that this visitor may see, as a pick card. */
function pickFor(gameId, picks, limits) {
  if (!picks?.board || !gameId) return { pick: null, locked: false };
  const { open } = openPickIds(picks.board, limits);
  const { recommended, leans } = splitBoard(picks.board);
  const onGame = [...recommended, ...leans].filter((p) => String(p.gameId) === String(gameId));
  const shown = onGame.find((p) => open.has(p.id));
  if (!shown) return { pick: null, locked: onGame.length > 0 };
  return { pick: pickCard(shown, { asOf: picks.asOf, stale: picks.stale }), locked: false };
}

function injuriesFor(report) {
  if (!report) return null;
  const active = (report.injuries || [])
    .filter((p) => STATUS_ORDER[p.status] != null)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || (a.position === 'QB' ? -1 : 0) - (b.position === 'QB' ? -1 : 0));
  const s = report.summary || {};
  return {
    out: s.out || 0, doubtful: s.doubtful || 0, questionable: s.questionable || 0,
    players: active.slice(0, 3).map((p) => ({ name: p.name, position: p.position || null, status: p.statusLabel || p.status, injury: p.injury || null })),
    stale: !!report.stale,
  };
}

const newsFor = (data) => (data?.headlines || [])
  .filter((h) => h?.title && /^https:\/\//.test(String(h.url || '')))
  .slice(0, 2)
  .map((h) => ({ title: String(h.title).slice(0, 160), source: h.source || null, time: h.time || null, url: h.url }));

/**
 * @param {string[]} slugs  NFL team slugs
 * @param {{ connector: object, limits: object }} deps
 * @returns {Promise<{ teams: object[], week: number|null, asOf: number|null }>}
 */
export async function buildNflTeamHub(slugs, { connector, limits }) {
  const wanted = [...new Set((slugs || []).map((s) => String(s).toLowerCase()))]
    .map(getNflTeamBySlug).filter(Boolean).slice(0, HUB_MAX_TEAMS);
  if (wanted.length === 0) return { teams: [], week: null, asOf: null };

  const [standings, slate, ats, picks] = await Promise.all([
    settle(connector.standings()), settle(connector.games()), settle(connector.ats()), settle(connector.picks()),
  ]);
  const byes = new Set(slate?.slate?.byeTeams || []);

  const teams = await Promise.all(wanted.map(async (team) => {
    const [injuries, news] = await Promise.all([settle(connector.injuries(team.slug)), settle(connector.news(team.slug))]);
    const row = standings?.teams?.[team.slug] || null;
    const found = gameFor(team.slug, slate?.games);
    const { pick, locked } = pickFor(found?.game.gameId, picks, limits);
    return {
      sport: 'nfl',
      slug: team.slug,
      name: team.name,
      nickname: team.nickname,
      abbrev: team.abbrev,
      record: row?.record || null,
      standing: row?.division ? { division: row.division, rank: num(row.divisionRank), seed: num(row.playoffSeed), streak: row.streak || null } : null,
      ats: atsFor(team.slug, ats),
      bye: !found && byes.has(team.slug),
      game: found?.game || null,
      pick,
      pickLocked: locked,
      edges: found ? edgesFor(team, found.raw) : [],
      injuries: injuriesFor(injuries),
      news: newsFor(news),
    };
  }));

  return { teams, week: slate?.week ?? null, asOf: slate?.asOf ?? null };
}
