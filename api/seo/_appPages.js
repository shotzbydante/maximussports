/**
 * What the app's own pages say before any JavaScript runs.
 *
 * Every route of the app used to answer with the same index.html: the home
 * page's title and description, no canonical link, and nothing in the body.
 * Search engines saw 32 NFL team pages as copies of the home page, and AI
 * agents (which do not run JavaScript) saw nothing at all.
 *
 * api/seo/app.js serves the app's own index.html with, for the routes here:
 *   - the page's own title, description, canonical link and social tags
 *   - structured data (a team, a list of games, breadcrumbs)
 *   - a short plain-HTML summary inside #root, which React replaces the
 *     moment the app starts. People and crawlers get the same HTML.
 *
 * This file is pure: `matchAppPage` reads a path, `buildAppPage` turns a
 * match plus data into a page. Fetching lives in app.js.
 *
 * Like /nfl-picks it states only what the signed-out app already shows:
 * records, schedule, lines, and the call only for the week's public picks.
 */
import { ORIGIN, SITE, LEGAL } from '../../src/seo/siteCopy.js';
import { NFL_TEAMS, getNflTeamBySlug, getNflLogoUrl } from '../../src/sports/nfl/teams.js';
import { NBA_TEAMS, getNbaTeamBySlug } from '../../src/sports/nba/teams.js';
import { MLB_TEAMS, getMLBTeamBySlug } from '../../src/sports/mlb/teams.js';
import { getNbaEspnLogoUrl } from '../../src/utils/espnNbaLogos.js';
import { getMlbEspnLogoUrl } from '../../src/utils/espnMlbLogos.js';
import { gamePath } from './nfl-game.js';

export function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const ET = (iso, opts) => { try { return new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', ...opts }); } catch { return ''; } };
const kickoff = (iso) => (iso ? `${ET(iso, { weekday: 'short', month: 'short', day: 'numeric' })}, ${ET(iso, { hour: 'numeric', minute: '2-digit' })} ET` : '');
const signed = (v) => (v > 0 ? `+${v}` : `${v}`);
const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd']; const v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };

/* ── Routes ─────────────────────────────────────────────────────────────── */

/**
 * The routes served with their own head and summary. The keys are what
 * vercel.json rewrites to /api/seo/app?path=…; anything else is not ours.
 */
const STATIC = {
  '/nfl': 'nflHome',
  '/nfl/insights': 'nflBoard',
  '/nfl/games': 'nflGames',
  '/nfl/teams': 'nflTeams',
  '/nfl/news': 'nflNews',
  '/nfl/season-model': 'nflSeasonModel',
  '/nfl/ask': 'ask',
  '/ask': 'ask',
  '/record': 'record',
  '/max-heat': 'maxHeat',
  '/nba': 'nbaHome',
  '/nba/insights': 'nbaBoard',
  '/nba/games': 'nbaGames',
  '/nba/teams': 'nbaTeams',
  '/nba/news': 'nbaNews',
  '/nba/season-intel': 'nbaSeasonIntel',
  '/mlb': 'mlbHome',
  '/mlb/insights': 'mlbBoard',
  '/mlb/games': 'mlbGames',
  '/mlb/teams': 'mlbTeams',
  '/mlb/news': 'mlbNews',
  '/mlb/season-model': 'mlbSeasonModel',
};

/** @returns {{ kind: string, slug?: string, path: string }|null} */
export function matchAppPage(rawPath) {
  const path = String(rawPath || '').toLowerCase().replace(/\/+$/, '') || '/';
  if (STATIC[path]) return { kind: STATIC[path], path };
  let m = /^\/(nfl|nba|mlb)\/teams\/([a-z0-9-]+)$/.exec(path);
  if (m) return { kind: `${m[1]}Team`, slug: m[2], path };
  m = /^\/nfl\/games\/([a-z0-9]+)-at-([a-z0-9]+)$/.exec(path);
  if (m) return { kind: 'nflGame', away: m[1], home: m[2], path };
  return null;
}

/** Which data a page needs, so app.js fetches nothing more. */
export function needs(match) {
  const k = match?.kind || '';
  return {
    nflWeek: ['nflHome', 'nflBoard', 'nflGames', 'nflTeam', 'nflGame', 'maxHeat'].includes(k),
    nflStandings: ['nflTeams', 'nflTeam', 'nflSeasonModel'].includes(k),
    nbaStandings: ['nbaTeams', 'nbaTeam'].includes(k),
  };
}

/* ── Shared pieces ──────────────────────────────────────────────────────── */

const crumbs = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${ORIGIN}${path}` })),
});

const link = (href, text) => `<a href="${esc(href)}">${esc(text)}</a>`;
const list = (items) => (items.length ? `<ul>${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : '');

const SPORT_NAV = {
  nfl: [['/nfl-picks', 'NFL picks this week'], ['/nfl/insights', 'NFL picks board'], ['/nfl/games', 'NFL games and odds'], ['/nfl/teams', 'NFL teams'], ['/nfl/season-model', 'NFL season model'], ['/nfl/news', 'NFL news'], ['/record', 'Picks record'], ['/ask-maximus', 'Ask Maximus']],
  nba: [['/nba', 'NBA home'], ['/nba/insights', 'NBA picks'], ['/nba/games', 'NBA games today'], ['/nba/teams', 'NBA teams'], ['/nba/news', 'NBA news'], ['/record', 'Picks record']],
  mlb: [['/mlb', 'MLB home'], ['/mlb/insights', 'MLB picks'], ['/mlb/games', 'MLB games'], ['/mlb/teams', 'MLB teams'], ['/mlb/news', 'MLB news'], ['/record', 'Picks record']],
};

function navFor(sport) {
  const items = SPORT_NAV[sport] || SPORT_NAV.nfl;
  return `<h2>More from ${esc(SITE.name)}</h2>${list(items.map(([href, text]) => link(href, text)))}`;
}

/** One line for an NFL game on a list, linking its prediction page. */
function nflGameItem(g) {
  const a = g.teams.away;
  const h = g.teams.home;
  const bits = [];
  if (g.status === 'final') bits.push(`Final: ${a.abbrev} ${a.score}, ${h.abbrev} ${h.score}`);
  else {
    bits.push(kickoff(g.startTime));
    const sp = g.lines?.spreadHome;
    if (Number.isFinite(sp)) bits.push(sp === 0 ? 'pick’em' : sp < 0 ? `${h.nickname} ${signed(sp)}` : `${a.nickname} ${signed(-sp)}`);
    if (Number.isFinite(g.lines?.total)) bits.push(`total ${g.lines.total}`);
  }
  if (g.pick) bits.push(`Maximus pick: ${g.pick.label}`);
  return `${link(gamePath(g), `${a.name} at ${h.name}`)}: ${esc(bits.filter(Boolean).join(', '))}`;
}

const nflGames = (week) => (week?.games || []).filter((g) => g.teams?.away?.slug && g.teams?.home?.slug);

function gamesJsonLd(week, path) {
  const games = nflGames(week);
  if (!games.length) return null;
  return {
    '@type': 'ItemList',
    name: `${week.label || 'This week'}: NFL games`,
    itemListElement: games.map((g, i) => ({
      '@type': 'ListItem', position: i + 1,
      item: {
        '@type': 'SportsEvent',
        name: `${g.teams.away.name} at ${g.teams.home.name}`,
        url: `${ORIGIN}${gamePath(g)}`,
        startDate: g.startTime,
        sport: 'American football',
        homeTeam: { '@type': 'SportsTeam', name: g.teams.home.name, url: `${ORIGIN}/nfl/teams/${g.teams.home.slug}` },
        awayTeam: { '@type': 'SportsTeam', name: g.teams.away.name, url: `${ORIGIN}/nfl/teams/${g.teams.away.slug}` },
      },
    })),
    url: `${ORIGIN}${path}`,
  };
}

function weekSection(week, heading) {
  const games = nflGames(week);
  if (!games.length) return `<p>This week’s schedule is loading in the app. ${link('/nfl-picks', 'See this week’s NFL picks')}.</p>`;
  const picks = games.filter((g) => g.pick).sort((x, y) => (x.pick.rank || 9) - (y.pick.rank || 9));
  return `${picks.length ? `<h2>${esc(week.label || 'This week')}: top NFL picks</h2>${list(picks.map(nflGameItem))}<p>Each pick is locked at a real sportsbook price and graded on ${link('/record', 'the public record')}.</p>` : ''}
<h2>${esc(heading || `${week.label || 'This week'}: every NFL game`)}</h2>${list(games.map(nflGameItem))}`;
}

/* ── NFL ────────────────────────────────────────────────────────────────── */

function nflTeamPage(match, { nflWeek, nflStandings }) {
  const team = getNflTeamBySlug(match.slug);
  if (!team) return null;
  const s = nflStandings?.teams?.[team.slug] || null;
  const path = `/nfl/teams/${team.slug}`;
  const record = s?.games ? s.record : null;
  const facts = [];
  if (record) facts.push(`${record}${s.standing ? `, ${s.standing}` : ''}${s.playoffSeed ? `, No. ${s.playoffSeed} seed in the ${s.conference}` : ''}`);
  const game = nflGames(nflWeek).find((g) => g.teams.away.slug === team.slug || g.teams.home.slug === team.slug) || null;
  const bye = !game && (nflWeek?.byeTeams || []).some((b) => b.slug === team.slug);

  const title = `${team.name}: Record, Power Rating, Schedule & Odds | ${SITE.name}`;
  const description = `${team.name}${record ? ` (${record})` : ''}: ${game ? `${nflWeek.label} odds and prediction vs the ${game.teams.away.slug === team.slug ? game.teams.home.nickname : game.teams.away.nickname}, ` : ''}record, playoff seed, power rating, roster talent by position group, schedule, Super Bowl odds and the latest news.`;

  const rows = [
    ['Division', team.division],
    ['Conference', team.conference],
    record ? ['Record', record] : null,
    s?.standing ? ['Division standing', s.standing] : null,
    s?.playoffSeed ? ['Playoff seed', `No. ${s.playoffSeed} in the ${s.conference}`] : null,
    s?.streak ? ['Streak', s.streak] : null,
    s?.pointsFor != null && s?.pointsAgainst != null ? ['Points for and against', `${s.pointsFor} for, ${s.pointsAgainst} against (${signed(s.pointDiff)})`] : null,
    s?.homeRecord ? ['Home', s.homeRecord] : null,
    s?.roadRecord ? ['Road', s.roadRecord] : null,
    s?.divisionRecord ? ['In the division', s.divisionRecord] : null,
  ].filter(Boolean);

  let gameHtml = '';
  if (game) {
    const home = game.teams.home.slug === team.slug;
    const opp = home ? game.teams.away : game.teams.home;
    gameHtml = `<h2>${esc(nflWeek.label)}: ${esc(team.nickname)} ${home ? 'vs' : 'at'} ${esc(opp.nickname)}</h2>
<p>${nflGameItem(game)}.</p>
<p>${link(gamePath(game), `${game.teams.away.nickname} vs ${game.teams.home.nickname} prediction, odds and pick`)} · ${link(`/nfl/teams/${opp.slug}`, `${opp.name} team page`)}</p>`;
  } else if (bye) {
    gameHtml = `<h2>${esc(nflWeek.label)}</h2><p>The ${esc(team.nickname)} are on bye. ${link('/nfl-picks', 'This week’s NFL picks')}.</p>`;
  }

  const rivals = NFL_TEAMS.filter((t) => t.division === team.division)
    .map((t) => ({ t, st: nflStandings?.teams?.[t.slug] }))
    .sort((a, b) => (a.st?.divisionRank ?? 9) - (b.st?.divisionRank ?? 9));
  const divisionHtml = `<h2>${esc(team.division)} standings</h2>${list(rivals.map(({ t, st }) => `${t.slug === team.slug ? `<strong>${esc(t.name)}</strong>` : link(`/nfl/teams/${t.slug}`, t.name)}${st?.games ? `: ${esc(st.record)}` : ''}`))}`;

  const ask = (q) => `/ask?q=${encodeURIComponent(q)}`;
  const body = `<p>${esc(team.name)}${facts.length ? `: ${esc(facts[0])}.` : ` play in the ${esc(team.division)}.`} The ${esc(team.nickname)} page in the app has the Maximus power rating, every starter rated by position group, projected wins, the schedule, Super Bowl odds and the latest news.</p>
<table>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
${gameHtml}
${divisionHtml}
<h2>Ask Maximus about the ${esc(team.nickname)}</h2>${list([
    link(ask(`Break down the ${team.nickname} game`), `Break down the ${team.nickname} game`),
    link(ask(`What is your pick for the ${team.nickname}?`), `What is your pick for the ${team.nickname}?`),
    link(ask(`Who is hurt on the ${team.nickname}?`), `Who is hurt on the ${team.nickname}?`),
  ])}
${navFor('nfl')}`;

  return {
    path, title, description,
    h1: `${team.name}: record, schedule, odds and picks`,
    body,
    image: getNflLogoUrl(team.slug),
    jsonLd: [
      {
        '@type': 'SportsTeam', '@id': `${ORIGIN}${path}#team`, name: team.name, alternateName: team.nickname,
        sport: 'American football', url: `${ORIGIN}${path}`, logo: getNflLogoUrl(team.slug),
        memberOf: [{ '@type': 'SportsOrganization', name: team.division }, { '@type': 'SportsOrganization', name: 'National Football League', alternateName: 'NFL' }],
      },
      crumbs([['NFL', '/nfl'], ['Teams', '/nfl/teams'], [team.name, path]]),
    ],
  };
}

function nflTeamsPage(match, { nflStandings }) {
  const byDiv = {};
  for (const t of NFL_TEAMS) (byDiv[t.division] ||= []).push(t);
  const sections = Object.entries(byDiv).map(([div, teams]) => {
    const rows = teams.map((t) => ({ t, st: nflStandings?.teams?.[t.slug] }))
      .sort((a, b) => (a.st?.divisionRank ?? 9) - (b.st?.divisionRank ?? 9));
    return `<h2>${esc(div)}</h2>${list(rows.map(({ t, st }) => `${link(`/nfl/teams/${t.slug}`, t.name)}${st?.games ? `: ${esc(st.record)}${st.playoffSeed ? `, No. ${st.playoffSeed} seed` : ''}` : ''}`))}`;
  }).join('\n');
  return {
    path: match.path,
    title: `NFL Team Intel: Standings, Power Ratings & Super Bowl Odds | ${SITE.name}`,
    description: 'Every NFL team by division with record, playoff seed, point differential, Maximus power rating and Super Bowl odds. A page for each of the 32 teams.',
    h1: 'NFL teams: standings, power ratings and Super Bowl odds',
    body: `<p>All 32 NFL teams by division. Each team page has its record, playoff seed, power rating, roster talent by position group, schedule and odds.</p>${sections}${navFor('nfl')}`,
    jsonLd: [
      { '@type': 'ItemList', name: 'NFL teams', itemListElement: NFL_TEAMS.map((t, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ORIGIN}/nfl/teams/${t.slug}`, name: t.name })) },
      crumbs([['NFL', '/nfl'], ['Teams', '/nfl/teams']]),
    ],
  };
}

function nflWeekPage(match, { nflWeek }, o) {
  const ld = gamesJsonLd(nflWeek, match.path);
  return {
    path: match.path,
    title: `${o.title} | ${SITE.name}`,
    description: o.description,
    h1: o.h1,
    body: `<p>${esc(o.lede)}</p>${weekSection(nflWeek, o.listHeading)}${o.after || ''}${navFor('nfl')}`,
    jsonLd: [ld, crumbs(o.crumbs)].filter(Boolean),
  };
}

function nflGamePage(match, { nflWeek }) {
  const away = getNflTeamBySlug(match.away);
  const home = getNflTeamBySlug(match.home);
  if (!away || !home) return null;
  const game = nflGames(nflWeek).find((g) => g.teams.away.slug === away.slug && g.teams.home.slug === home.slug) || null;
  const title = `${away.nickname} at ${home.nickname}: Odds, Matchups and Pick | ${SITE.name}`;
  const description = `${away.name} at ${home.name}${game ? `, ${kickoff(game.startTime)}` : ''}: the spread, total and moneyline, every starter rated by position group, injuries, weather and the Maximus call.`;
  return {
    path: match.path, title, description,
    h1: `${away.name} at ${home.name}: odds, matchups and the Maximus call`,
    body: `${game ? `<p>${nflGameItem(game)}.</p>` : ''}
<p>${game ? link(gamePath(game), `${away.nickname} vs ${home.nickname} prediction, odds and pick`) : link('/nfl/games', 'This week’s NFL games')} · ${link(`/nfl/teams/${away.slug}`, away.name)} · ${link(`/nfl/teams/${home.slug}`, home.name)}</p>
${navFor('nfl')}`,
    jsonLd: [
      {
        '@type': 'SportsEvent', name: `${away.name} at ${home.name}`, url: `${ORIGIN}${match.path}`, sport: 'American football',
        ...(game?.startTime ? { startDate: game.startTime } : {}),
        homeTeam: { '@type': 'SportsTeam', name: home.name, url: `${ORIGIN}/nfl/teams/${home.slug}` },
        awayTeam: { '@type': 'SportsTeam', name: away.name, url: `${ORIGIN}/nfl/teams/${away.slug}` },
      },
      crumbs([['NFL', '/nfl'], ['Games', '/nfl/games'], [`${away.nickname} at ${home.nickname}`, match.path]]),
    ],
  };
}

/* ── NBA and MLB teams ──────────────────────────────────────────────────── */

function nbaTeamPage(match, { nbaStandings }) {
  const team = getNbaTeamBySlug(match.slug);
  if (!team) return null;
  const s = nbaStandings?.teams?.[team.slug] || null;
  const path = `/nba/teams/${team.slug}`;
  const record = s && (s.wins || s.losses) ? s.record : null;
  const rows = [
    ['Conference', team.conference],
    ['Division', team.division],
    record ? ['Record', record] : null,
    s?.rank ? ['Conference standing', `${ordinal(s.rank)} in the ${team.conference} Conference`] : null,
    s?.gbDisplay && s.gbDisplay !== '—' ? ['Games behind', s.gbDisplay] : null,
    s?.streak ? ['Streak', s.streak] : null,
    s?.l10 ? ['Last ten', s.l10] : null,
  ].filter(Boolean);
  const rivals = NBA_TEAMS.filter((t) => t.division === team.division);
  const logo = getNbaEspnLogoUrl(team.slug);
  return {
    path,
    title: `${team.name}: Record, Schedule, Title Odds & News | ${SITE.name}`,
    description: `${team.name}${record ? ` (${record})` : ''}: record, ${team.conference} Conference standing, schedule and results, picks against the spread, championship odds and the latest headlines.`,
    h1: `${team.name}: record, schedule, odds and picks`,
    body: `<p>${esc(team.name)}${record ? ` are ${esc(record)}${s?.rank ? `, ${esc(ordinal(s.rank))} in the ${esc(team.conference)} Conference` : ''}.` : ` play in the ${esc(team.division)} Division.`} The team page in the app has the schedule and results, championship odds, the Maximus call on each game and the latest news.</p>
<table>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table>
<h2>${esc(team.division)} Division</h2>${list(rivals.map((t) => {
      const st = nbaStandings?.teams?.[t.slug];
      return `${t.slug === team.slug ? `<strong>${esc(t.name)}</strong>` : link(`/nba/teams/${t.slug}`, t.name)}${st && (st.wins || st.losses) ? `: ${esc(st.record)}` : ''}`;
    }))}
${navFor('nba')}`,
    image: logo,
    jsonLd: [
      {
        '@type': 'SportsTeam', '@id': `${ORIGIN}${path}#team`, name: team.name, sport: 'Basketball', url: `${ORIGIN}${path}`,
        ...(logo ? { logo } : {}),
        memberOf: [{ '@type': 'SportsOrganization', name: `${team.division} Division` }, { '@type': 'SportsOrganization', name: 'National Basketball Association', alternateName: 'NBA' }],
      },
      crumbs([['NBA', '/nba'], ['Teams', '/nba/teams'], [team.name, path]]),
    ],
  };
}

function nbaTeamsPage(match, { nbaStandings }) {
  const byDiv = {};
  for (const t of NBA_TEAMS) (byDiv[t.division] ||= []).push(t);
  return {
    path: match.path,
    title: `NBA Standings, Records & Title Odds for All 30 Teams | ${SITE.name}`,
    description: 'Every NBA team’s record, conference standing, last ten and championship odds, by division, with a page for each of the 30 teams.',
    h1: 'NBA teams: standings, records and title odds',
    body: Object.entries(byDiv).map(([div, teams]) => `<h2>${esc(div)} Division</h2>${list(teams.map((t) => {
      const st = nbaStandings?.teams?.[t.slug];
      return `${link(`/nba/teams/${t.slug}`, t.name)}${st && (st.wins || st.losses) ? `: ${esc(st.record)}` : ''}`;
    }))}`).join('\n') + navFor('nba'),
    jsonLd: [
      { '@type': 'ItemList', name: 'NBA teams', itemListElement: NBA_TEAMS.map((t, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ORIGIN}/nba/teams/${t.slug}`, name: t.name })) },
      crumbs([['NBA', '/nba'], ['Teams', '/nba/teams']]),
    ],
  };
}

function mlbTeamPage(match) {
  const team = getMLBTeamBySlug(match.slug);
  if (!team) return null;
  const path = `/mlb/teams/${team.slug}`;
  const rivals = MLB_TEAMS.filter((t) => t.division === team.division);
  const logo = getMlbEspnLogoUrl(team.slug);
  return {
    path,
    title: `${team.name}: Record, Schedule, Odds & News | ${SITE.name}`,
    description: `${team.name} (${team.division}): record, schedule and results, season projection, World Series odds, the Maximus call on each game and the latest headlines.`,
    h1: `${team.name}: record, schedule, odds and picks`,
    body: `<p>The ${esc(team.name)} play in the ${esc(team.division)}. The team page in the app has the schedule and results, the season projection, World Series odds, the Maximus call on each game and the latest news.</p>
<h2>${esc(team.division)}</h2>${list(rivals.map((t) => (t.slug === team.slug ? `<strong>${esc(t.name)}</strong>` : link(`/mlb/teams/${t.slug}`, t.name))))}
${navFor('mlb')}`,
    image: logo,
    jsonLd: [
      {
        '@type': 'SportsTeam', '@id': `${ORIGIN}${path}#team`, name: team.name, sport: 'Baseball', url: `${ORIGIN}${path}`,
        ...(logo ? { logo } : {}),
        memberOf: [{ '@type': 'SportsOrganization', name: team.division }, { '@type': 'SportsOrganization', name: 'Major League Baseball', alternateName: 'MLB' }],
      },
      crumbs([['MLB', '/mlb'], ['Teams', '/mlb/teams'], [team.name, path]]),
    ],
  };
}

function mlbTeamsPage(match) {
  const byDiv = {};
  for (const t of MLB_TEAMS) (byDiv[t.division] ||= []).push(t);
  return {
    path: match.path,
    title: `MLB Teams: Records, Projections & World Series Odds | ${SITE.name}`,
    description: 'All 30 MLB teams by division, each with its record, schedule, season projection, World Series odds and news.',
    h1: 'MLB teams: records, projections and World Series odds',
    body: Object.entries(byDiv).map(([div, teams]) => `<h2>${esc(div)}</h2>${list(teams.map((t) => link(`/mlb/teams/${t.slug}`, t.name)))}`).join('\n') + navFor('mlb'),
    jsonLd: [
      { '@type': 'ItemList', name: 'MLB teams', itemListElement: MLB_TEAMS.map((t, i) => ({ '@type': 'ListItem', position: i + 1, url: `${ORIGIN}/mlb/teams/${t.slug}`, name: t.name })) },
      crumbs([['MLB', '/mlb'], ['Teams', '/mlb/teams']]),
    ],
  };
}

/* ── Pages with fixed words ─────────────────────────────────────────────── */

const FIXED = {
  nflNews: { sport: 'nfl', title: 'NFL News: Injuries, Trades, Playoff Picture & Odds', description: 'The NFL headlines that move lines: injury reports, quarterback changes, trades, the playoff picture and odds news, plus the latest video.', h1: 'NFL news that moves the lines', lede: 'Injury reports, quarterback changes, trades, the playoff picture and odds news, gathered from across the league and updated through the day.' },
  nflSeasonModel: { sport: 'nfl', title: 'NFL Season Intelligence: Projected Wins, Playoff Odds & Power Ratings', description: 'Schedule-aware projected wins, simulated playoff, division and top-seed odds, and power ratings for all 32 NFL teams.', h1: 'NFL season model: projected wins, playoff odds and power ratings', lede: 'Projected wins for all 32 teams from the schedule that is left, with simulated playoff, division and top-seed odds and the Maximus power rating for each team.', teams: 'nfl' },
  ask: { sport: 'nfl', path: '/nfl/ask', title: 'Ask Maximus: NFL Picks, Prices and Matchups, Answered', description: 'Ask Maximus about this week’s NFL picks, spreads, totals and matchups. Every answer comes with the price, the book and the reason. Three free questions a day, no account needed.', h1: 'Ask Maximus: an AI assistant for NFL betting questions', lede: 'Ask about any NFL game, pick, price or injury in plain English. Maximus answers from the live board: the picks, the prices at each sportsbook, injuries, weather and matchups. Three questions a day with no account.', extra: `<h2>Questions to try</h2>${list(['Break down the 49ers game', 'Show the DEN pick', 'How did our picks do today?'].map((q) => link(`/ask?q=${encodeURIComponent(q)}`, q)))}<p>${link('/ask-maximus', 'How Ask Maximus works, with real answers')}.</p>` },
  record: { sport: 'nfl', title: 'Picks Record: Every Graded Pick, Win or Lose', description: 'The Maximus Sports public record: every recommended pick and lean with the line, price and sportsbook it was locked at and how it was graded against the final score. NFL, NBA, MLB and college basketball.', h1: 'The public record: every graded pick', lede: 'Every recommended pick is saved with its line, price, sportsbook and the time it was locked, before the game starts. It is graded against the final score and stays on this page, win or lose.' },
  nbaHome: { sport: 'nba', title: 'NBA Picks, Odds and Betting Insights Today', description: 'NBA picks against the spread, totals and moneylines for tonight’s games, with live scores, odds, standings and team pages for all 30 teams.', h1: 'NBA picks, odds and betting insights', lede: 'Tonight’s NBA games with the spread, total and moneyline, the Maximus call on each game, live scores and a page for every team.', teams: 'nba' },
  nbaBoard: { sport: 'nba', title: 'NBA Odds Insights: Picks Against the Spread, Moneylines & Totals', description: 'NBA picks for tonight across spreads, moneylines and totals, each with the reasoning behind it, plus a lean on every game and a graded record.', h1: 'NBA picks against the spread, moneylines and totals', lede: 'A call on every NBA game tonight in every market, ranked by conviction, with recommended picks locked at a real sportsbook price and graded in public.' },
  nbaGames: { sport: 'nba', title: 'NBA Games Today: Scores, Spreads, Totals & Moneylines', description: 'Every NBA game today with live scores, consensus spreads, totals and moneylines, and the Maximus call on each game.', h1: 'NBA games today: scores, spreads and totals', lede: 'Every NBA game on tonight’s slate with live scores, the consensus spread, total and moneyline, and the Maximus call.' },
  nbaNews: { sport: 'nba', title: 'NBA News: Injuries, Trades and Odds', description: 'The NBA headlines that move lines: injury reports, rest days, trades and odds news, updated through the day.', h1: 'NBA news that moves the lines', lede: 'Injury reports, rest days, trades and odds news from across the NBA, updated through the day.' },
  nbaSeasonIntel: { sport: 'nba', title: 'NBA Season Intelligence: Projections, Playoff Odds & Power Ratings', description: 'Projected wins, playoff and title odds and power ratings for all 30 NBA teams.', h1: 'NBA season intelligence', lede: 'Projected wins, playoff and championship odds and power ratings for all 30 NBA teams.', teams: 'nba' },
  mlbHome: { sport: 'mlb', title: 'MLB Picks, Odds and Betting Insights', description: 'MLB picks on the run line, totals and moneylines, with live scores, odds, season projections and a page for every team.', h1: 'MLB picks, odds and betting insights', lede: 'MLB games with the run line, total and moneyline, the Maximus call on each game, season projections and a page for every team.', teams: 'mlb' },
  mlbBoard: { sport: 'mlb', title: 'MLB Picks: Run Lines, Moneylines & Totals', description: 'MLB picks across run lines, moneylines and totals, locked at a real sportsbook price and graded in public.', h1: 'MLB picks: run lines, moneylines and totals', lede: 'A call on every MLB game in every market, with recommended picks locked at a real sportsbook price and graded in public.' },
  mlbGames: { sport: 'mlb', title: 'MLB Games: Scores, Run Lines, Totals & Moneylines', description: 'Every MLB game with live scores, run lines, totals and moneylines, and the Maximus call on each game.', h1: 'MLB games: scores, run lines and totals', lede: 'Every MLB game on the slate with live scores, the run line, total and moneyline, and the Maximus call.' },
  mlbNews: { sport: 'mlb', title: 'MLB News: Injuries, Trades and Odds', description: 'The MLB headlines that move lines: injuries, lineup news, trades and odds news.', h1: 'MLB news that moves the lines', lede: 'Injuries, lineup news, trades and odds news from across MLB.' },
  mlbSeasonModel: { sport: 'mlb', title: 'MLB Season Model: Projected Wins and World Series Odds', description: 'Projected wins, playoff odds and World Series odds for all 30 MLB teams.', h1: 'MLB season model: projected wins and World Series odds', lede: 'Projected wins, playoff odds and World Series odds for all 30 MLB teams.', teams: 'mlb' },
};

const TEAM_LISTS = {
  nfl: () => NFL_TEAMS.map((t) => link(`/nfl/teams/${t.slug}`, t.name)),
  nba: () => NBA_TEAMS.map((t) => link(`/nba/teams/${t.slug}`, t.name)),
  mlb: () => MLB_TEAMS.map((t) => link(`/mlb/teams/${t.slug}`, t.name)),
};
const SPORT_NAME = { nfl: 'NFL', nba: 'NBA', mlb: 'MLB' };

function fixedPage(match, o) {
  const path = o.path || match.path;
  const sport = SPORT_NAME[o.sport];
  return {
    path,
    title: `${o.title} | ${SITE.name}`,
    description: o.description,
    h1: o.h1,
    body: `<p>${esc(o.lede)}</p>${o.extra || ''}${o.teams ? `<h2>${SPORT_NAME[o.teams]} team pages</h2>${list(TEAM_LISTS[o.teams]())}` : ''}${navFor(o.sport)}`,
    jsonLd: [crumbs(path === `/${o.sport}` ? [[sport, path]] : [[sport, `/${o.sport}`], [o.h1.split(':')[0], path]])],
  };
}

/* ── Build ──────────────────────────────────────────────────────────────── */

/**
 * @param {object} match  from matchAppPage
 * @param {object} data   { nflWeek, nflStandings, nbaStandings }, any of them null
 * @returns {object|null} null when the path names a team or game that does not exist
 */
export function buildAppPage(match, data = {}) {
  if (!match) return null;
  const week = data.nflWeek;
  const label = week?.label || 'This week';
  switch (match.kind) {
    case 'nflTeam': return nflTeamPage(match, data);
    case 'nflTeams': return nflTeamsPage(match, data);
    case 'nflGame': return nflGamePage(match, data);
    case 'nbaTeam': return nbaTeamPage(match, data);
    case 'nbaTeams': return nbaTeamsPage(match, data);
    case 'mlbTeam': return mlbTeamPage(match);
    case 'mlbTeams': return mlbTeamsPage(match);
    case 'nflHome': return nflWeekPage(match, data, {
      title: `NFL Picks, Odds and Predictions: ${label}`,
      description: `${label} NFL picks against the spread, over/under and moneyline, with the odds for every game, the week’s top picks locked at a real sportsbook price, team pages and the public record.`,
      h1: `NFL picks, odds and predictions: ${label}`,
      lede: 'A call on every NFL game against the spread, on the total and on the moneyline. Recommended picks are locked at a real sportsbook price and graded in public.',
      crumbs: [['NFL', '/nfl']],
      after: `<h2>NFL team pages</h2>${list(TEAM_LISTS.nfl())}`,
    });
    case 'nflBoard': return nflWeekPage(match, data, {
      title: 'NFL Odds Insights: Picks Against the Spread, Moneylines & Totals',
      description: `${label} NFL picks for every game across spreads, moneylines and totals, recommended only when the price beats the market, locked when published and graded against final scores and the closing line.`,
      h1: `NFL picks board: ${label}`,
      lede: 'The board makes a call on every NFL game in every market, ranked from strongest to weakest. The top picks are open to everyone; a free account opens the rest.',
      crumbs: [['NFL', '/nfl'], ['Picks board', '/nfl/insights']],
    });
    case 'nflGames': return nflWeekPage(match, data, {
      title: 'NFL Games, Scores, Spreads & Totals This Week',
      description: `Every NFL game in ${label} with kickoff times, live scores, consensus spreads and totals, moneylines and the Maximus model projection.`,
      h1: `NFL games, odds and scores: ${label}`,
      lede: 'Every game on this week’s schedule with its kickoff, spread and total. Each game links to its prediction page with the odds, the position-group matchups and the Maximus call.',
      listHeading: `${label}: NFL schedule and odds`,
      crumbs: [['NFL', '/nfl'], ['Games', '/nfl/games']],
    });
    case 'maxHeat': return nflWeekPage(match, data, {
      title: 'MAX HEAT 5: This Week’s Five NFL Picks, Live',
      description: 'The MAX HEAT 5: five NFL picks a week from Maximus Sports, each with its price, sportsbook and reason, tracked live and graded in public.',
      h1: 'MAX HEAT 5: five NFL picks a week',
      lede: 'Five NFL picks a week, each with its price, sportsbook and reason, tracked live through the games and graded on the public record.',
      crumbs: [['NFL', '/nfl'], ['MAX HEAT 5', '/max-heat']],
    });
    default:
      if (FIXED[match.kind]) return fixedPage(match, FIXED[match.kind]);
      return null;
  }
}

/* ── HTML ───────────────────────────────────────────────────────────────── */

const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

/** The block between index.html's seo:head markers, for one page. */
export function headHtml(page, { index = true } = {}) {
  const url = `${ORIGIN}${page.path === '/' ? '' : page.path}`;
  const image = `${ORIGIN}/og.png`;
  const graph = { '@context': 'https://schema.org', '@graph': [{ '@type': 'WebPage', '@id': `${url}#page`, url, name: page.title, description: page.description, isPartOf: { '@id': `${ORIGIN}/#site` } }, ...(page.jsonLd || [])] };
  // data-mx-ssr: SEOHead removes these once the page sets its own, so the
  // rendered page never carries two descriptions or two canonical links.
  const a = 'data-mx-ssr=""';
  return `    <!-- seo:head:start (written per page by api/seo/app.js) -->
    <meta name="robots" content="${index ? 'index, follow, max-snippet:-1, max-image-preview:large' : 'noindex, follow'}" ${a} />
    <title>${esc(page.title)}</title>
    <meta name="description" content="${esc(page.description)}" ${a} />
    <link rel="canonical" href="${esc(url)}" ${a} />
    <link rel="alternate" type="text/plain" href="/llms.txt" title="Maximus Sports for AI agents" />
    <meta property="og:title" content="${esc(page.title)}" ${a} />
    <meta property="og:description" content="${esc(page.description)}" ${a} />
    <meta property="og:url" content="${esc(url)}" ${a} />
    <meta property="og:image" content="${image}" ${a} />
    <meta property="og:type" content="website" ${a} />
    <meta property="og:site_name" content="${esc(SITE.name)}" ${a} />
    <meta name="twitter:card" content="summary_large_image" ${a} />
    <meta name="twitter:title" content="${esc(page.title)}" ${a} />
    <meta name="twitter:description" content="${esc(page.description)}" ${a} />
    <meta name="twitter:image" content="${image}" ${a} />
    <script type="application/ld+json">${json(graph)}</script>
    <!-- seo:head:end -->`;
}

const PRE_CSS = '.mx-pre{max-width:860px;margin:0 auto;padding:24px 20px 48px;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1b2740}'
  + '.mx-pre h1{font-size:28px;line-height:1.2;margin:8px 0 12px}.mx-pre h2{font-size:19px;margin:26px 0 8px}'
  + '.mx-pre a{color:#1f5fd6}.mx-pre ul{padding-left:20px}.mx-pre li{margin:4px 0}.mx-pre table{border-collapse:collapse;margin:8px 0}'
  + '.mx-pre th,.mx-pre td{text-align:left;padding:4px 14px 4px 0;border-bottom:1px solid #e3e8f0}.mx-pre th{font-weight:600;color:#55627a}'
  + '.mx-pre .crumbs,.mx-pre .fine{font-size:13px;color:#55627a}';

/** The summary that sits in #root until React replaces it. */
export function summaryHtml(page) {
  const trail = (page.jsonLd || []).find((n) => n?.['@type'] === 'BreadcrumbList');
  const crumbsHtml = trail ? `<nav class="crumbs" aria-label="Breadcrumb">${link('/', SITE.name)} › ${trail.itemListElement.map((x, i, all) => (i === all.length - 1 ? esc(x.name) : link(x.item.replace(ORIGIN, ''), x.name))).join(' › ')}</nav>` : '';
  return `<style>${PRE_CSS}</style><main class="mx-pre">${crumbsHtml}<h1>${esc(page.h1)}</h1>
${page.body}
<p class="fine">${link('/', SITE.name)} · ${link('/about', 'About')} · ${link('/llms.txt', 'llms.txt')} · ${link('/privacy', 'Privacy')} · ${link('/terms', 'Terms')}</p>
<p class="fine">${esc(LEGAL)}</p></main>`;
}

/**
 * index.html with one page's head, and its summary in #root.
 * Falls back to the shell unchanged when its markers are missing.
 */
export function injectPage(shell, page, opts = {}) {
  const headRe = /[ \t]*<!-- seo:head:start[\s\S]*?<!-- seo:head:end -->/;
  const bodyRe = /[ \t]*<!-- seo:body:start[\s\S]*?<!-- seo:body:end -->/;
  const rootRe = /<div id="root">([\s\S]*?)<\/div>(\s*(?:<script|<\/body>))/;
  if (!headRe.test(shell) || !rootRe.test(shell)) return shell;
  return shell
    .replace(headRe, () => headHtml(page, opts))
    // The site-wide summary in <noscript> repeats on every page; this page has its own.
    .replace(bodyRe, '')
    .replace(rootRe, (_, inner, tail) => `<div id="root">${inner}${summaryHtml(page)}</div>${tail}`);
}
