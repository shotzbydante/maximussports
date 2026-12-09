/**
 * "Where they stand": season record, standing, playoff seed (or poll rank) and
 * season record against the spread for the teams a Called It recap highlights.
 *
 * Record, standing and seed come from ESPN's team page. ATS is counted from the
 * team's completed regular-season games, each graded against the closing
 * spread ESPN shows for that game (its pickcenter, DraftKings). Games without a
 * closing spread are left out; when too few have one, ATS is left off rather
 * than shown on a thin sample.
 */

const ESPN = 'https://site.api.espn.com/apis/site/v2/sports';
const CONFERENCE = {
  nba: { 5: 'East', 6: 'West' },
  nfl: { 8: 'AFC', 7: 'NFC' },
};
/** Share of completed games that need a closing line before an ATS record is shown. */
export const MIN_ATS_COVERAGE = 0.7;
const CONCURRENCY = 8;

async function getJson(url, fetcher, ms = 8000) {
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(ms) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function pool(items, fn, limit = CONCURRENCY) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      out[k] = await fn(items[k], k);
    }
  }));
  return out;
}

const ordinal = (n) => {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
};

const scoreOf = (c) => {
  const v = c?.score;
  const n = Number(typeof v === 'object' && v ? v.value ?? v.displayValue : v);
  return Number.isFinite(n) ? n : null;
};

/** The home team's closing spread from a game summary's pickcenter, or null. */
export function closingHomeSpread(summary) {
  const pc = (summary?.pickcenter ?? []).find((p) => p?.pointSpread?.home?.close?.line != null || Number.isFinite(Number(p?.spread)));
  if (!pc) return null;
  const close = Number(String(pc.pointSpread?.home?.close?.line ?? '').replace(/^PK$/i, '0'));
  if (Number.isFinite(close) && pc.pointSpread?.home?.close?.line != null) return close;
  const spread = Number(pc.spread);
  return Number.isFinite(spread) ? spread : null;
}

/** Completed regular-season games from a team schedule: [{ id, mine, theirs, home }]. */
export function completedGames(schedule, teamId) {
  const out = [];
  for (const ev of schedule?.events ?? []) {
    const comp = ev?.competitions?.[0];
    if (!comp?.status?.type?.completed) continue;
    if (ev.seasonType && Number(ev.seasonType.type ?? ev.seasonType.id) !== 2) continue;
    const me = comp.competitors?.find((c) => String(c.id ?? c.team?.id) === String(teamId));
    const them = comp.competitors?.find((c) => c !== me);
    const mine = scoreOf(me);
    const theirs = scoreOf(them);
    if (!me || mine == null || theirs == null) continue;
    out.push({ id: String(ev.id), mine, theirs, home: me.homeAway === 'home', conf: comp.conferenceCompetition == null ? null : comp.conferenceCompetition === true });
  }
  return out;
}

/** ATS from games and closing home spreads: { w, l, p, lined, played }. */
export function atsRecord(games, homeSpreads) {
  const t = { w: 0, l: 0, p: 0, lined: 0, played: games.length };
  for (const g of games) {
    const hs = homeSpreads.get(g.id);
    if (hs == null) continue;
    t.lined++;
    const line = g.home ? hs : -hs;
    const cover = g.mine - g.theirs + line;
    if (cover > 0) t.w++;
    else if (cover < 0) t.l++;
    else t.p++;
  }
  return t;
}

export const atsText = (t) => (t && t.played && t.lined / t.played >= MIN_ATS_COVERAGE ? `${t.w}-${t.l}${t.p ? `-${t.p}` : ''}` : null);

/**
 * ESPN's standing line, made readable. Teams filed straight under a conference
 * get "14th in Eastern Conference Division": drop the stray "Division", and
 * drop the line when the seed says the same thing. A college team with no
 * conference game yet is "1st" in a table of zeros, so show just the
 * conference name until league play starts. ESPN schedules often leave the
 * conference flag out (confGames null); then November and December count as
 * before league play.
 */
export function standingText(sport, summary, { seed = null, confGames = null, now = new Date() } = {}) {
  if (!summary) return null;
  const s = String(summary).replace(/\bConference Division\b/, 'Conference').trim();
  if (sport === 'ncaam') {
    const preLeague = confGames === 0 || (confGames == null && now.getUTCMonth() >= 10);
    if (preLeague) return s.replace(/^\S+\s+in\s+/i, '') || null;
    return s;
  }
  if (/\bConference\b/.test(s) && !/\bDivision\b/.test(s) && seed) return null;
  return s;
}

/** Standing, seed and record from ESPN's team page. */
export function teamFacts(sport, body, { confGames = null } = {}) {
  const team = body?.team ?? {};
  const total = (team.record?.items ?? []).find((r) => r.type === 'total') ?? team.record?.items?.[0];
  const stat = (name) => total?.stats?.find((x) => x.name === name)?.value;
  const seed = Number(stat('playoffSeed'));
  const conf = CONFERENCE[sport]?.[Number(team.groups?.parent?.id)] ?? (team.groups?.isConference ? CONFERENCE[sport]?.[Number(team.groups?.id)] : undefined);
  const rank = Number(team.rank);
  let seedText = null;
  if (sport === 'ncaam') seedText = rank >= 1 && rank <= 25 ? `AP No. ${rank}` : null;
  else if (seed >= 1) seedText = `${ordinal(seed)} seed${conf ? ` in the ${conf}` : ''}`;
  return {
    record: total?.summary ?? null,
    standing: standingText(sport, team.standingSummary, { seed: seedText, confGames }),
    seed: seedText,
  };
}

/**
 * The sheet for up to 4 teams ({ id, name, logo, abbr, color }). Every call is
 * best effort: a team with nothing found is dropped, a missing piece is null.
 */
export async function loadTeamSheet(sport, espnPath, teams, fetcher = fetch) {
  const list = teams.filter((t) => t?.id).slice(0, 4);
  if (!list.length) return [];
  const pages = await pool(list, (t) => getJson(`${ESPN}/${espnPath}/teams/${encodeURIComponent(t.id)}`, fetcher));
  const schedules = await pool(list, (t) => getJson(`${ESPN}/${espnPath}/teams/${encodeURIComponent(t.id)}/schedule`, fetcher));
  const games = list.map((t, i) => completedGames(schedules[i], t.id));
  const ids = [...new Set(games.flat().map((g) => g.id))];
  const spreads = new Map();
  await pool(ids, async (id) => {
    const s = await getJson(`${ESPN}/${espnPath}/summary?event=${encodeURIComponent(id)}`, fetcher);
    const hs = closingHomeSpread(s);
    if (hs != null) spreads.set(id, hs);
  });
  return list.map((t, i) => {
    const flagged = games[i].some((g) => g.conf != null);
    const facts = teamFacts(sport, pages[i], { confGames: flagged ? games[i].filter((g) => g.conf).length : null });
    const ats = games[i].length ? atsRecord(games[i], spreads) : null;
    return { id: t.id, name: t.name, abbr: t.abbr, color: t.color, logo: t.logo, ...facts, ats: atsText(ats), atsGames: ats?.lined ?? 0 };
  }).filter((t) => t.record || t.standing || t.ats);
}
