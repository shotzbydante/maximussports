/**
 * GET /sitemap.xml — Dynamic sitemap.
 * Rewritten from vercel.json: /sitemap.xml → /api/seo/sitemap
 *
 * Routes use canonical /ncaam/... prefix for sport-specific pages.
 * Global pages (settings, privacy, terms) at root.
 */

import { TEAMS } from '../../src/data/teams.js';
import { NFL_TEAMS } from '../../src/sports/nfl/teams.js';
import { NBA_TEAMS } from '../../src/sports/nba/teams.js';
import { MLB_TEAMS } from '../../src/sports/mlb/teams.js';
import { getPublicWeek } from '../_lib/nflPublicWeek.js';
import { gamePath } from './nfl-game.js';

const ORIGIN = 'https://maximussports.ai';

function urlEntry(path, opts = {}) {
  const { changefreq = 'daily', priority = '0.7', lastmod = null } = opts;
  return `  <url>
    <loc>${ORIGIN}${path}</loc>
${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;
}

export default async function handler(req, res) {
  // An hour, not a day: the list of game pages changes when the week turns over.
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');

  const today = new Date().toISOString().slice(0, 10);

  // This week's game pages. Without the schedule the sitemap still lists everything else.
  const week = await getPublicWeek().catch(() => null);
  const gameUrls = (week?.games || [])
    .filter((g) => g.teams?.away?.slug && g.teams?.home?.slug)
    .map((g) => urlEntry(gamePath(g), { changefreq: 'hourly', priority: '0.9', lastmod: today }));

  // lastmod only where the page really changes that day: a sitemap that
  // stamps every page with today's date teaches search engines to ignore it.
  const live = (path, priority, changefreq = 'daily') => urlEntry(path, { changefreq, priority, lastmod: today });
  const page = (path, priority, changefreq = 'weekly') => urlEntry(path, { changefreq, priority });

  const urls = [
    // The site, NFL first: it is the sport in season and the one with the deepest coverage.
    live('/', '1.0'),
    live('/nfl-picks', '1.0', 'hourly'),
    ...gameUrls,
    live('/nfl/insights', '0.95', 'hourly'),
    live('/nfl', '0.9', 'hourly'),
    live('/nfl/games', '0.9', 'hourly'),
    live('/record', '0.85'),
    live('/max-heat', '0.85'),
    live('/boxofficespecial', '0.7'),
    page('/ask-maximus', '0.85'),
    page('/nfl/ask', '0.8'),
    live('/nfl/teams', '0.85'),
    ...NFL_TEAMS.map((t) => live(`/nfl/teams/${t.slug}`, '0.8')),
    live('/nfl/season-model', '0.75'),
    live('/nfl/news', '0.7', 'hourly'),
    page('/about', '0.7'),

    // NBA: in season.
    live('/nba', '0.85', 'hourly'),
    live('/nba/insights', '0.85', 'hourly'),
    live('/nba/games', '0.8', 'hourly'),
    live('/nba/teams', '0.8'),
    ...NBA_TEAMS.map((t) => live(`/nba/teams/${t.slug}`, '0.7')),
    live('/nba/news', '0.6', 'hourly'),

    // College basketball.
    live('/ncaam', '0.7', 'hourly'),
    live('/ncaam/insights', '0.75', 'hourly'),
    live('/ncaam/college-basketball-picks-today', '0.75', 'hourly'),
    live('/ncaam/games', '0.7', 'hourly'),
    live('/ncaam/teams', '0.7'),
    ...TEAMS.map((t) => live(`/ncaam/teams/${t.slug}`, '0.55')),
    live('/ncaam/news', '0.5', 'hourly'),
    page('/ncaam/bracketology', '0.6'),
    page('/ncaam/march-madness-betting-intelligence', '0.6'),

    // MLB: off season; the pages stay listed at low priority.
    page('/mlb', '0.5'),
    page('/mlb/teams', '0.4'),
    ...MLB_TEAMS.map((t) => page(`/mlb/teams/${t.slug}`, '0.3', 'monthly')),
  ].join('\n');

  // The made-up college matchup pages (/ncaam/games/<a>-vs-<b>-prediction for
  // every pair of top teams in a conference) are no longer listed: most of
  // those games are not on anyone's schedule, and 105 thin pages made up
  // most of the sitemap. The pages still answer if linked.

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;

  return res.status(200).send(xml);
}
