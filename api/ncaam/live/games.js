/**
 * GET /api/ncaam/live/games?scope=featured|all&date=YYYY-MM-DD&top25=1
 *
 * Today's Division I slate with live scores and consensus lines, in the
 * same shape as /api/nfl/live/games and /api/nba/live/games.
 *
 *   scope=featured  (default) games with a ranked team or a team the app covers
 *   scope=all       every Division I game
 *
 * Per-book prices are left out of this response to keep it small on a
 * 150-game Saturday; /api/ncaam/picks/built carries them for the games
 * that have a call.
 */

import { getNcaamSlate } from '../../_lib/ncaamSlate.js';
import { fetchRankingsSource } from '../../_sources.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const scope = req.query?.scope === 'all' ? 'all' : 'featured';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query?.date || '') ? req.query.date : null;
  const withBooks = req.query?.books === '1';

  const [slate, ranks] = await Promise.all([
    getNcaamSlate({ date }),
    req.query?.top25 === '1' ? fetchRankingsSource().catch(() => null) : null,
  ]);
  const counts = { live: 0, upcoming: 0, final: 0 };
  const featuredCounts = { live: 0, upcoming: 0, final: 0 };
  for (const g of slate.games) {
    if (counts[g.status] != null) counts[g.status] += 1;
    if (g.featured && featuredCounts[g.status] != null) featuredCounts[g.status] += 1;
  }
  const featured = slate.games.filter((g) => g.featured);
  // A quiet day can have no featured game at all; show the whole slate then.
  const useAll = scope === 'all' || featured.length === 0;
  const list = (useAll ? slate.games : featured)
    .map((g) => (withBooks ? g : { ...g, market: { ...g.market, books: undefined } }));

  return res.status(200).json({
    sport: 'ncaam',
    date: slate.date,
    scope: useAll ? 'all' : 'featured',
    games: list,
    counts: useAll ? counts : featuredCounts,
    totalGames: slate.games.length,
    featuredGames: featured.length,
    // AP Top 25, for the home page's side column.
    top25: ranks ? (ranks.rankings || []).slice(0, 25).map((r) => ({
      rank: r.rank, name: r.teamName, record: r.recordSummary || null,
      logo: r.teamId ? `https://a.espncdn.com/i/teamlogos/ncaa/500/${r.teamId}.png` : null,
    })) : undefined,
    oddsAsOf: slate.oddsAsOf ? new Date(slate.oddsAsOf).toISOString() : null,
    generatedAt: new Date().toISOString(),
  });
}
