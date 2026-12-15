/**
 * GET /api/games/report?sport=nba                         → who may miss tonight, by team (for pick cards)
 * GET /api/games/report?sport=nba&away=lal&home=bos       → one game's injury report and headlines
 *
 * College games also take `gameId` (the ESPN event id, for teams the league
 * report does not carry) and, for teams without a page here, `awayName` and
 * `homeName` so the headline search has something to search for.
 */

import { getGameInjuries, getInjurySummaries, SPORTS } from '../_lib/gameInjuries.js';
import { getGameNews } from '../_lib/gameNews.js';
import { getNflTeamBySlug } from '../../src/sports/nfl/teams.js';
import { getNbaTeamBySlug, nbaNickname } from '../../src/sports/nba/teams.js';
import { getTeamBySlug } from '../../src/data/teams.js';
import { schoolName } from '../../src/features/ncaam/schoolName.js';

const clean = (v, max = 60) => String(v || '').replace(/[^\p{L}\p{N} .&'()-]/gu, '').trim().slice(0, max);
const slugOk = (v) => /^[a-z0-9-]{1,48}$/.test(v);

/** What to search for and what a headline has to mention, for one team. */
export function newsTeam(sport, slug, givenName) {
  if (sport === 'nfl') {
    const t = getNflTeamBySlug(slug);
    return t ? { slug, search: t.nickname, words: [t.nickname] } : null;
  }
  if (sport === 'nba') {
    const t = getNbaTeamBySlug(slug);
    if (!t) return null;
    const nick = nbaNickname(slug);
    return { slug, search: nick, words: [nick] };
  }
  const ours = getTeamBySlug?.(slug);
  const name = clean(ours ? (schoolName(ours.name) || ours.name) : givenName);
  return name ? { slug, search: name, words: [name] } : null;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const q = req.query || {};
  const sport = String(q.sport || '').toLowerCase();
  if (!SPORTS.includes(sport)) return res.status(400).json({ error: 'Unknown sport' });

  const away = String(q.away || '').toLowerCase();
  const home = String(q.home || '').toLowerCase();

  if (!away && !home) {
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=900');
    return res.status(200).json({ sport, ...(await getInjurySummaries(sport)) });
  }
  if (!slugOk(away) || !slugOk(home)) return res.status(400).json({ error: 'Unknown team' });

  const awayTeam = newsTeam(sport, away, q.awayName);
  const homeTeam = newsTeam(sport, home, q.homeName);
  if (sport !== 'ncaam' && (!awayTeam || !homeTeam)) return res.status(404).json({ error: 'Unknown team' });

  const gameId = /^\d+$/.test(String(q.gameId || '')) ? String(q.gameId) : null;
  const [injuries, news] = await Promise.all([
    getGameInjuries({ sport, away, home, gameId }),
    getGameNews({ sport, away: awayTeam, home: homeTeam }),
  ]);

  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, stale-while-revalidate=900');
  return res.status(200).json({ sport, away, home, injuries, news: news.headlines, newsOk: news.ok });
}
